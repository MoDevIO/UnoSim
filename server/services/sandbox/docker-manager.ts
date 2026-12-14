/**
 * Docker-Manager: Manages Docker container lifecycle, setup, and event handling
 * Extracted from Etappe A: Docker-Lifecycle refactoring
 */

import type { IProcessController } from "../process-controller";
import type { ArduinoOutputParser, ParsedStderrOutput } from "../arduino-output-parser";
import { Logger } from "@shared/logger";
import type { SimulationTimeoutManager } from "../simulation-timeout-manager";
import { normalizeSimulationTimeout } from "@shared/input-limits";
import type { PinStateChange } from "@shared/types/arduino.types";
import { config } from "../../config";
import {
  appendCompilerDiagnostics,
  limitCompilerDiagnostics,
  type CompilerDiagnosticsBuffer,
} from "../compiler-diagnostics";

const RUNTIME_START_MARKER = "[[RUNTIME_START]]";
/** Stderr lines kept while the compile phase has not ended; the first lines of a program arrive in a window of a few. */
const MAX_HELD_STDERR_LINES = 500;
const IO_REGISTRY_MARKER = "[[IO_REGISTRY_START]]";
/**
 * Compile output kept between chunks for the marker search: enough for a marker
 * split across chunks plus the context that decides whether it counts.
 */
const MARKER_SCAN_CARRY = RUNTIME_START_MARKER.length - 1 + IO_REGISTRY_MARKER.length + 1;

/**
 * Finds the runtime marker in `output` starting at or after `minStart`; matches
 * before it were already rejected when their chunk arrived. Each call therefore
 * scans only new output plus a constant carry.
 */
function findRuntimeStartMarker(output: string, minStart = 0): { start: number; end: number } | null {
  let searchFrom = minStart;
  while (searchFrom < output.length) {
    const start = output.indexOf(RUNTIME_START_MARKER, searchFrom);
    if (start < 0) return null;

    const isLineStart = start === 0 || output[start - 1] === "\n";
    const followsRegistryMarker = output.startsWith(IO_REGISTRY_MARKER, start - IO_REGISTRY_MARKER.length);
    if (isLineStart || followsRegistryMarker) {
      return { start, end: start + RUNTIME_START_MARKER.length };
    }
    searchFrom = start + 1;
  }
  return null;
}

/**
 * Drops the part of the latest chunk that follows the marker start from the
 * diagnostics; a marker that began in the carry also removes its already-kept prefix.
 */
function keepDiagnosticsBeforeMarker(buffer: CompilerDiagnosticsBuffer, scanned: string, carryLength: number, markerStart: number): void {
  if (markerStart >= carryLength) {
    appendCompilerDiagnostics(buffer, scanned.slice(carryLength, markerStart));
  } else if (!buffer.omittedChars) {
    buffer.value = buffer.value.slice(0, buffer.value.length - (carryLength - markerStart));
  }
}

interface DockerManagerCallbacks {
  onOutput: (line: string, isComplete?: boolean) => void;
  onPinState: (pin: number, type: PinStateChange, value: number) => void;
  onError: (line: string) => void;
}

interface DockerProcessConfig {
  flushBatchers: () => void;
  flushMessageQueue: () => void;
  /** Use a getter so the guard reflects the live value, preventing stale-capture bugs. */
  getProcessKilled: () => boolean;
  executionTimeout?: number;
  onStateTransition?: (state: "running" | "stopped") => void;
}

interface DockerEventHandlers {
  onCompileError?: (error: string) => void;
  onCompileSuccess?: () => void;
  onRuntimeStart?: () => void;
  onExit?: (code: number | null) => void;
}

interface DockerHandlerState {
  isCompilePhase: { value: boolean };
  compileErrorBuffer: CompilerDiagnosticsBuffer;
  compileSuccessSent: { value: boolean };
  totalOutputBytes: { value: number };
  processStartTime: number | null;
  stderrFallbackBuffer: string;
  runtimeOutputBuffer: { value: string };
  flushTimer: NodeJS.Timeout | null;
}

type HandleParsedLineDelegate = (parsed: ParsedStderrOutput, callbacks: DockerManagerCallbacks) => void;
type OutputBudgetState = Pick<DockerHandlerState, "totalOutputBytes">;
type StdoutHandlerState = Pick<DockerHandlerState, "isCompilePhase" | "compileErrorBuffer" | "compileSuccessSent" | "totalOutputBytes"> & Partial<Pick<DockerHandlerState, "processStartTime" | "runtimeOutputBuffer">>;
type StderrHandlerState = Pick<DockerHandlerState, "isCompilePhase" | "compileErrorBuffer" | "totalOutputBytes" | "stderrFallbackBuffer"> & Partial<Pick<DockerHandlerState, "processStartTime">>;
type DockerExitState = Pick<DockerHandlerState, "isCompilePhase" | "compileErrorBuffer" | "compileSuccessSent" | "stderrFallbackBuffer"> & Partial<Pick<DockerHandlerState, "processStartTime" | "runtimeOutputBuffer">>;
type DockerRuntimeState = Pick<DockerHandlerState, "isCompilePhase" | "compileErrorBuffer" | "compileSuccessSent" | "totalOutputBytes" | "stderrFallbackBuffer"> & Partial<Pick<DockerHandlerState, "processStartTime" | "flushTimer" | "runtimeOutputBuffer">>;

export class DockerManager {
  private readonly logger = new Logger("DockerManager");
  /**
   * Stderr lines of the run that arrived before the compile phase ended. The phase ends when the marker is read
   * from stdout; stdout and stderr are two pipes without a common order, so the first lines the program wrote
   * (its first serial output goes through stderr) can be read before the marker. They are replayed at its end.
   */
  private readonly heldStderr = new WeakMap<{ value: boolean }, string[]>();
  private readonly SANDBOX_CONFIG = {
    maxOutputBytes: config.sandbox.resources.maxOutputBytes, // Max 100MB output
    maxExecutionTimeSec: config.sandbox.resources.maxExecutionTimeSec, // Max 60 seconds runtime
  };

  constructor(
    private readonly processController: IProcessController,
    private readonly stderrParser: ArduinoOutputParser,
    private readonly timeoutManager: SimulationTimeoutManager,
    private readonly handleParsedLine: HandleParsedLineDelegate,
    private readonly onTerminationRequested?: () => void,
  ) {}

  private consumeOutputBudget(state: OutputBudgetState, data: Buffer | string, callbacks: DockerManagerCallbacks): boolean {
    const counter = state.totalOutputBytes;
    counter.value += Buffer.byteLength(data);
    if (counter.value <= this.SANDBOX_CONFIG.maxOutputBytes) return true;
    this.onTerminationRequested?.();
    this.processController.kill("SIGKILL");
    callbacks.onError("Output size limit exceeded");
    return false;
  }

  /**
   * Start the simulation runtime timeout after the RUNTIME_START marker.
   * Compilation and sandbox startup are protected by the separate startup watchdog.
   */
  setupDockerTimeout(executionTimeout: number | undefined, callbacks: DockerManagerCallbacks): void {
    const timeoutSec = normalizeSimulationTimeout(executionTimeout);

    const handleTimeout = () => {
      this.onTerminationRequested?.();
      this.processController.kill("SIGKILL");
      callbacks.onOutput(`--- Simulation timeout (${timeoutSec}s) ---`, true);
      this.logger.info(`Docker runtime timeout after ${timeoutSec}s`);
    };

    this.timeoutManager.schedule(timeoutSec * 1000, handleTimeout);
  }

  /**
   * Protect the compile/startup phase until RUNTIME_START is observed.
   * This is an internal guard and is intentionally independent of timeoutSec.
   */
  private setupDockerStartupTimeout(callbacks: DockerManagerCallbacks): void {
    const startupTimeoutSec = this.SANDBOX_CONFIG.maxExecutionTimeSec;
    this.timeoutManager.schedule(startupTimeoutSec * 1000, () => {
      this.onTerminationRequested?.();
      this.processController.kill("SIGKILL");
      callbacks.onOutput(`--- Sandbox startup timeout (${startupTimeoutSec}s) ---`, true);
      this.logger.warn(`Docker sandbox startup timeout after ${startupTimeoutSec}s`);
    });
  }

  /**
   * Setup Docker stdout handler (detects end of compile phase, parses output)
   */
  setupStdoutHandler(
    callbacks: DockerManagerCallbacks,
    state: StdoutHandlerState,
    onCompileSuccess?: () => void,
    onRuntimeStart?: () => void,
  ): void {
    const isCompilePhase = state.isCompilePhase;
    const compileSuccessSent = state.compileSuccessSent;
    // The last compile output, kept so a marker split across chunks is still found.
    let scanCarry = "";

    this.processController.onStdout((data) => {
      const str = data.toString();

      if (!this.consumeOutputBudget(state, data, callbacks)) return;

      if (isCompilePhase.value) {
        // g++ stderr is redirected to stdout by the Docker command. Keep all
        // compile output out of the runtime stream and wait for the explicit
        // sentinel before declaring compilation successful. Diagnostics are
        // bounded and the marker search only looks at new output.
        const scanned = scanCarry + str;
        // Only a marker that ends in the new chunk can be new.
        const markerMatch = findRuntimeStartMarker(scanned, Math.max(0, scanCarry.length - RUNTIME_START_MARKER.length + 1));
        if (!markerMatch) {
          appendCompilerDiagnostics(state.compileErrorBuffer, str);
          scanCarry = scanned.slice(-MARKER_SCAN_CARRY);
          return;
        }

        const runtimeOutput = scanned.slice(markerMatch.end).replace(/^\r?\n/, "");
        keepDiagnosticsBeforeMarker(state.compileErrorBuffer, scanned, scanCarry.length, markerMatch.start);
        isCompilePhase.value = false;
        this.releaseHeldStderr(isCompilePhase, state.processStartTime, callbacks);
        onRuntimeStart?.();
        if (!compileSuccessSent.value && onCompileSuccess) {
          compileSuccessSent.value = true;
          onCompileSuccess();
        }
        this.forwardRuntimeStdout(runtimeOutput, state, callbacks);
        return;
      }

      this.forwardRuntimeStdout(str, state, callbacks);
    });
  }

  private forwardRuntimeStdout(
    output: string,
    state: Pick<StdoutHandlerState, "processStartTime" | "runtimeOutputBuffer">,
    callbacks: DockerManagerCallbacks,
  ): void {
    const runtimeOutputBuffer = state.runtimeOutputBuffer ?? { value: "" };
    const lines = `${runtimeOutputBuffer.value}${output}`.split(/\r?\n/);
    runtimeOutputBuffer.value = lines.pop() ?? "";
    state.runtimeOutputBuffer = runtimeOutputBuffer;
    lines.forEach((line) => {
      // Filter the compile-phase sentinel added by buildCompileAndRunCommand.
      // Its sole purpose is to trigger the isCompilePhase reset above and
      // must not be forwarded to the protocol parser or the client.
      if (!line || line === RUNTIME_START_MARKER) return;
      const parsed = this.stderrParser.parseStderrLine(line, state.processStartTime || 0);
      this.handleParsedLine(parsed, callbacks);
    });
  }

  private flushRuntimeStdout(
    state: Pick<StdoutHandlerState, "processStartTime" | "runtimeOutputBuffer">,
    callbacks: DockerManagerCallbacks,
  ): void {
    const runtimeOutputBuffer = state.runtimeOutputBuffer;
    if (!runtimeOutputBuffer?.value) return;
    this.forwardRuntimeStdout("\n", state, callbacks);
  }

  private holdStderrLine(phase: { value: boolean }, line: string): void {
    const held = this.heldStderr.get(phase) ?? [];
    if (held.length < MAX_HELD_STDERR_LINES) held.push(line);
    this.heldStderr.set(phase, held);
  }

  /** Replays the protocol lines (serial output, pin events, registry) that were read before the runtime start; plain text stays dropped as it was. */
  private releaseHeldStderr(phase: { value: boolean }, processStartTime: number | null | undefined, callbacks: DockerManagerCallbacks): void {
    const held = this.heldStderr.get(phase);
    if (!held) return;
    this.heldStderr.delete(phase);
    for (const line of held) {
      const parsed = this.stderrParser.parseStderrLine(line, processStartTime || 0);
      if (parsed.type === "text") continue;
      this.handleParsedLine(parsed, callbacks);
    }
  }

  /**
   * Setup Docker stderr handlers (raw + fallback + readline)
   */
  setupStderrHandlers(
    callbacks: DockerManagerCallbacks,
    state: StderrHandlerState,
  ): void {
    const isCompilePhase = state.isCompilePhase;
    const compileErrorBuffer = state.compileErrorBuffer;
    const useFallbackParser = !this.processController.supportsStderrLineStreaming();

    // Raw stderr stream for compile aggregation
    this.processController.onStderr((data) => {
      if (!this.consumeOutputBudget(state, data, callbacks)) return;
      const chunk = data.toString();
      if (isCompilePhase.value && useFallbackParser) {
        appendCompilerDiagnostics(compileErrorBuffer, chunk);
      }

      // Fallback parsing when readline is unavailable
      if (useFallbackParser) {
        state.stderrFallbackBuffer = (state.stderrFallbackBuffer || "") + chunk;
        const lines = state.stderrFallbackBuffer.split(/\r?\n/);
        state.stderrFallbackBuffer = lines.pop() || "";

        for (const line of lines) {
          if (!line) continue;
          if (isCompilePhase.value) {
            this.holdStderrLine(isCompilePhase, line);
            continue;
          }
          const parsed = this.stderrParser.parseStderrLine(line, state.processStartTime || 0);
          this.handleParsedLine(parsed, callbacks);
        }
      }
    });

    // Readline-based stderr line stream (preferred when available)
    this.processController.onStderrLine((line) => {
      if (line.length === 0) return;
      if (isCompilePhase.value) {
        this.holdStderrLine(isCompilePhase, line);
        return;
      }
      const parsed = this.stderrParser.parseStderrLine(line, state.processStartTime || 0);
      this.handleParsedLine(parsed, callbacks);
    });
  }

  /**
   * Handle Docker process exit (cleanup, final parsing, callbacks)
   */
   
  handleDockerExit(
    callbacks: DockerManagerCallbacks,
    state: DockerExitState,
    code: number | null,
    config: DockerProcessConfig,
    handlers: DockerEventHandlers,
  ): void {
    const isCompilePhase = state.isCompilePhase;
    const compileErrorBuffer = state.compileErrorBuffer;
    const useFallbackParser = !this.processController.supportsStderrLineStreaming();

    // Flush any remaining data in stderr fallback buffer
    if (state.stderrFallbackBuffer && useFallbackParser && !isCompilePhase.value) {
      const buffered = state.stderrFallbackBuffer;
      state.stderrFallbackBuffer = "";
      if (buffered.trim()) {
        const parsed = this.stderrParser.parseStderrLine(buffered, state.processStartTime || 0);
        this.handleParsedLine(parsed, callbacks);
      }
    }

    if (!isCompilePhase.value) {
      this.flushRuntimeStdout(state, callbacks);
    }

    // Flush message queue before exit
    config.flushMessageQueue();

    // Flush batchers if not still in compile phase
    if (!isCompilePhase.value || code === 0) {
      config.flushBatchers();
    }

    // Report compile errors or success
    if (code !== 0 && isCompilePhase.value && handlers.onCompileError) {
      const compileError = compileErrorBuffer.value
        ? limitCompilerDiagnostics(compileErrorBuffer.value, compileErrorBuffer.omittedChars)
        : `Simulation build failed (exit code ${code}).`;
      handlers.onCompileError(this.cleanCompilerErrors(compileError));
    } else if (code === 0 && handlers.onCompileSuccess && !state.compileSuccessSent.value) {
      state.compileSuccessSent.value = true;
      handlers.onCompileSuccess();
    }

    // Call exit callback (guard: only if process wasn't terminated by stop())
    if (!config.getProcessKilled() && handlers.onExit) handlers.onExit(code);
  }

  /**
   * Setup all Docker handlers (timeout, stdout, stderr, close)
   */
   
  setupDockerHandlers(
    callbacks: DockerManagerCallbacks,
    state: DockerRuntimeState,
    config: DockerProcessConfig,
    handlers: DockerEventHandlers,
  ): void {
    // Keep startup protection active until the first valid runtime marker.
    this.setupDockerStartupTimeout(callbacks);
    let runtimeTimeoutStarted = false;
    const handleRuntimeStart = () => {
      if (runtimeTimeoutStarted) return;
      runtimeTimeoutStarted = true;
      this.setupDockerTimeout(config.executionTimeout, callbacks);
      handlers.onRuntimeStart?.();
    };

    this.processController.onError((err) => {
      this.logger.error(`Docker process error: ${err.message}`);
      callbacks.onError(`Docker process failed: ${err.message}`);
    });

    this.setupStdoutHandler(callbacks, state, handlers.onCompileSuccess, handleRuntimeStart);
    this.setupStderrHandlers(callbacks, state);

    this.processController.onClose((code) => {
      this.timeoutManager.clear();
      this.handleDockerExit(
        callbacks,
        state,
        code,
        config,
        handlers,
      );
    });
  }

  /**
   * Clean up compiler error messages
   */
  private cleanCompilerErrors(errors: string): string {
    return errors.replaceAll("/sandbox/sketch.cpp", "sketch.ino").replaceAll(/(?:\/[^\s:/]+)+\/temp\/[a-f0-9-]+\/sketch\.cpp/gi, "sketch.ino").trim();
  }

  /**
   * Complete Docker orchestration: spawn process and setup all handlers
   * This consolidates runInDocker + setupDockerHandlers into a single delegated call
   */
   
  async runInDockerWithHandlers(
    dockerArgs: string[],
    callbacks: DockerManagerCallbacks,
    state: DockerRuntimeState,
    config: DockerProcessConfig,
    handlers: DockerEventHandlers,
  ): Promise<void> {
    try {
      // Clear listeners from previous run before spawning new process
      this.processController.clearListeners();

      // Spawn Docker process
      await this.processController.spawn("docker", dockerArgs);
      this.logger.info("🚀 Docker: Compile + Run in single container");
      
      // Record process start time and transition to running
      state.processStartTime = Date.now();
      config.onStateTransition?.("running");

      // Setup all handlers for Docker process
      this.setupDockerHandlers(
        callbacks,
        state,
        config,
        handlers,
      );
    } catch (err) {
      this.logger.error(`Docker process spawn failed: ${err instanceof Error ? err.message : String(err)}`);
      config.onStateTransition?.("stopped");
      throw err;
    }
  }
}
