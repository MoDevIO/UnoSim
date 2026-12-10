// execution-manager.ts
// Orchestrates the complete simulation lifecycle (prepare, compile, run)
// Extracted from SandboxRunner to reduce runner complexity

import { randomUUID } from "node:crypto";
import { Logger } from "@shared/logger";
import type { IOPinRecord } from "@shared/schema";
import type { PinStateChange } from "@shared/types/arduino.types";
import type { IProcessController } from "../process-controller";
import { ArduinoOutputParser as StderrParser } from "../arduino-output-parser";
import { RegistryManager } from "../registry-manager";
import { SimulationTimeoutManager } from "../simulation-timeout-manager";
import { SketchFileBuilder } from "../sketch-file-builder";
import { LocalCompiler } from "../local-compiler";
import { PinStateBatcher, type PinStateBatch } from "../pin-state-batcher";
import { SerialOutputBatcher } from "../serial-output-batcher";
import type { RunSketchOptions } from "../run-sketch-types";
import { getSandboxStartSemaphore } from "./docker-compile-semaphore";
import { DockerManager } from "./docker-manager";
import { StreamHandler } from "./stream-handler";
import { FilesystemHelper } from "./filesystem-helper";
import { config } from "../../config";
import { normalizeBaudrate, normalizeSimulationTimeout } from "@shared/input-limits";
import { sketchSerialBaud } from "@shared/parser-patterns";
import { canTransition } from "../simulation-state-machine";
import { createProcessExecutionPort, type ProcessExecution } from "../process-execution-port";
import { OutputCollector } from "../output-collector";
import { RuntimeTextLimiter } from "./runtime-text-limiter";
import { flushMessageQueue, flushBatchers, cleanupExecutionContainer } from "./execution-phases/cleanup-phase";
import { scheduleExecutionTimeout } from "./execution-phases/timeout-phase";
import { createStreamCallbacks, delegateParsedLineToStreamHandler, handleStderrFallbackData } from "./execution-phases/stream-phase";
import { runLocalStart, runDockerStart, type LocalStartContext, type DockerStartContext, type DockerStartParams, type TransitionToFn } from "./execution-phases/start-phase";
import { performCompilation, type PrepareContext } from "./execution-phases/prepare-phase";
import { compileMetricsTracker, sandboxStartWaitSamplesTracker } from "../server-metrics";

export enum SimulationState {
  STOPPED = "stopped",
  STARTING = "starting",
  RUNNING = "running",
  PAUSED = "paused",
  ERROR = "error",
}

export const SANDBOX_CONFIG = {
  dockerImage: config.sandbox.dockerImage,
  useDocker: config.serverMode === "docker",
  maxMemoryMB: config.sandbox.resources.memoryMB,
  cpuLimit: config.sandbox.resources.cpuLimit,
  maxCpuPercent: Math.round(Number.parseFloat(config.sandbox.resources.cpuLimit) * 100),
  pidsLimit: config.sandbox.resources.pidsLimit,
  maxExecutionTimeSec: config.sandbox.resources.maxExecutionTimeSec,
  maxOutputBytes: config.sandbox.resources.maxOutputBytes,
  noNetwork: true,
  readOnlyFs: true,
  dropCapabilities: true,
};

// Type aliases for callbacks
// Output / error / pin state callbacks (from sandbox runner to consumers)
type OutputCallback = (line: string, isComplete?: boolean) => void;
type PinStateCallback = (pin: number, type: PinStateChange, value: number) => void;
type ErrorCallback = (line: string) => void;

export interface TelemetryMetrics {
  timestamp: number;
  intendedPinChangesPerSecond: number;
  actualPinChangesPerSecond: number;
  droppedPinChangesPerSecond: number;
  batchesPerSecond: number;
  avgStatesPerBatch: number;
  serialOutputPerSecond: number;
  serialBytesPerSecond: number;
  serialBytesTotal: number;
  serialIntendedBytesPerSecond: number;
  serialDroppedBytesPerSecond: number;
}

type TelemetryCallback = (metrics: TelemetryMetrics) => void;

type ProcessMessage =
  | { type: "pinState"; data: { pin: number; stateType: PinStateChange; value: number } }
  | { type: "output"; data: { line: string; isComplete?: boolean } }
  | { type: "error"; data: { line: string } };

type DockerState = {
  isCompilePhase: { value: boolean };
  compileErrorBuffer: { value: string };
  compileSuccessSent: { value: boolean };
  totalOutputBytes: { value: number };
  processStartTime: number | null;
  stderrFallbackBuffer: string;
  runtimeOutputBuffer: { value: string };
  flushTimer: NodeJS.Timeout | null;
};

interface ExecutionCallbacks {
  onOutput: OutputCallback;
  onError: ErrorCallback;
  onPinState?: PinStateCallback;
}

type IORegistryCallback = (registry: IOPinRecord[], baudrate: number | undefined, reason?: string) => void;

// Nullable type aliases
type Nullable<T> = T | null;

export interface ExecutionState {
  outputBuffer: string;
  outputBufferIndex: number;
  isSendingOutput: boolean;
  totalOutputBytes: number;
  messageQueue: ProcessMessage[];
  pauseStartTime: Nullable<number>;
  totalPausedTime: number;
  isCompiling: boolean;
  currentSketchDir: Nullable<string>;
  currentRegistryFile: Nullable<string>;
  processStartTime: Nullable<number>;
  onOutputCallback: Nullable<OutputCallback>;
  pinStateCallback: Nullable<PinStateCallback>;
  errorCallback: Nullable<ErrorCallback>;
  telemetryCallback: Nullable<TelemetryCallback>;
  ioRegistryCallback?: IORegistryCallback;
  pinStateBatcher: Nullable<PinStateBatcher>;
  serialOutputBatcher: Nullable<SerialOutputBatcher>;
  backpressurePaused: boolean;
  baudrate: number;
  stderrFallbackBuffer: string;
  flushTimer: Nullable<NodeJS.Timeout>;
  state: SimulationState;
  processKilled: boolean;
  pendingCleanup: boolean;
  processController: IProcessController;
  currentContainerName?: string;
  terminationRequested?: boolean;
  dockerAvailable?: boolean;
  dockerImageBuilt?: boolean;
  outputCollector?: OutputCollector;
  /** Increments with every run on this state; a run whose number is no longer current is stale. */
  runGeneration?: number;
  /** Aborted when the current run is stopped or superseded. */
  runAbort?: AbortController | null;
  /** Budget of the current run for sketch-controlled runtime text lines. */
  runtimeTextLimiter?: RuntimeTextLimiter | null;
  /** Receives the runtime's [[TIME_FROZEN]] acknowledgement while a pause waits for it. */
  onTimeFrozen?: ((pause: number) => void) | null;
}

/**
 * Identity of one runSketch call. The execution state is reused across runs
 * (pooled runners), so every step after an await must check that its run is
 * still the current one before it touches shared state.
 */
interface RunToken {
  readonly signal: AbortSignal;
  isStale(): boolean;
}

export class ExecutionManager {
  private readonly logger = new Logger("ExecutionManager");
  private readonly stderrParser = new StderrParser();
  private readonly registryManager: RegistryManager;
  private readonly timeoutManager: SimulationTimeoutManager;
  private readonly fileBuilder: SketchFileBuilder;
  private readonly localCompiler: LocalCompiler;
  private readonly dockerManager: DockerManager;
  private readonly streamHandler: StreamHandler;
  private readonly filesystemHelper: FilesystemHelper;
  private readonly processExecutor: ProcessExecution;

  constructor(
    registryManager: RegistryManager,
    timeoutManager: SimulationTimeoutManager,
    fileBuilder: SketchFileBuilder,
    localCompiler: LocalCompiler,
    dockerManager: DockerManager,
    streamHandler: StreamHandler,
    filesystemHelper: FilesystemHelper,
  ) {
    this.registryManager = registryManager;
    this.timeoutManager = timeoutManager;
    this.fileBuilder = fileBuilder;
    this.localCompiler = localCompiler;
    this.dockerManager = dockerManager;
    this.streamHandler = streamHandler;
    this.filesystemHelper = filesystemHelper;
    this.processExecutor = createProcessExecutionPort();
  }

  /**
   * Main execution entry point: orchestrates prepare → start → stream → timeout → cleanup
   */
  async runSketch(options: RunSketchOptions, state: ExecutionState): Promise<boolean> {
    const { code, onOutput, onError, onPinState, timeoutSec, onIORegistry, onTelemetry, onPinStateBatch } = options;

    // Transition to STARTING state
    const canStart = this.transitionTo(state, SimulationState.STARTING);
    if (!canStart) {
      this.logger.warn(`runSketch ignored - invalid state: ${state.state}`);
      return false;
    }

    const run = this.beginRun(state);

    // Clear pending cleanup for a fresh run
    state.pendingCleanup = false;

    // Create and start PinStateBatcher
    state.pinStateBatcher = new PinStateBatcher({
      tickIntervalMs: config.timeouts.batcherTickIntervalMs,
      onBatch: (batch: PinStateBatch) => {
        if (state.messageQueue && this.registryManager.isWaiting()) {
          for (const s of batch.states) {
            state.messageQueue.push({
              type: "pinState",
              data: { pin: s.pin, stateType: s.stateType, value: s.value },
            });
          }
        } else if (onPinStateBatch) {
          onPinStateBatch(batch);
        } else if (onPinState) {
          for (const s of batch.states) {
            onPinState(s.pin, s.stateType, s.value);
          }
        }
      },
    });
    state.pinStateBatcher.start();
    this.registryManager.setPinStateBatcher(state.pinStateBatcher);

    // Bind callbacks
    state.onOutputCallback = onOutput;
    state.errorCallback = onError;
    state.pinStateCallback = onPinState || null;
    state.telemetryCallback = onTelemetry || null;

    // Initialize run state
    this.initializeRunState(code, onOutput, onIORegistry, timeoutSec, state);

    // Create and start SerialOutputBatcher
    state.serialOutputBatcher = new SerialOutputBatcher({
      baudrate: state.baudrate,
      tickIntervalMs: config.timeouts.batcherTickIntervalMs,
      onChunk: (data: string, firstLineIncomplete?: boolean) => {
        if (typeof onOutput !== "function") return;

        if (state.backpressurePaused) {
          setTimeout(() => {
            if (
              state.backpressurePaused &&
              state.serialOutputBatcher &&
              !state.serialOutputBatcher.isOverloaded() &&
              state.state !== SimulationState.PAUSED &&
              state.processController.hasProcess()
            ) {
              this.logger.info("Backpressure relieved, sending SIGCONT");
              state.processController.kill("SIGCONT");
              state.backpressurePaused = false;
            }
          }, 0);
        }

        const endsWithNewline = data.endsWith("\n");
        const parts = data.split("\n");
        for (let i = 0; i < parts.length; i++) {
          const isLastPart = i === parts.length - 1;
          if (isLastPart && endsWithNewline) {
            break;
          }
          const isComplete = !isLastPart && !(i === 0 && firstLineIncomplete);
          onOutput(parts[i], isComplete);
        }
      },
    });
    state.serialOutputBatcher.start();
    this.registryManager.setSerialOutputBatcher(state.serialOutputBatcher);

    let files: { sketchDir: string; sketchFile: string; exeFile: string } | undefined;
    try {
      // Prepare environment
      files = await this.prepareEnvironment(code, options.headers, options.entryFile);
      if (run.isStale()) {
        this.cleanupAbandonedSketchDir(files.sketchDir);
        return false;
      }
      state.currentSketchDir = files.sketchDir;
      state.processKilled = false;

      if (state.pendingCleanup || state.processKilled || state.state === SimulationState.STOPPED) {
        this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
        return false;
      }

      // Create wrapped callbacks
      const wrapped = createStreamCallbacks(onOutput, onError, onPinState, state, {
        registryManager: this.registryManager,
        logger: this.logger,
      });

      // Setup and run simulation
      await this.setupSimulationProcess(files, wrapped, options, state, run);
      if (run.isStale()) return false;
      return (
        state.processController.hasProcess() &&
        (state.state === SimulationState.RUNNING || state.state === SimulationState.PAUSED) &&
        !state.processKilled
      );
    } catch (err) {
      this.handleRunFailure(err, files, options, state, run);
      return false;
    }
  }

  private handleRunFailure(
    err: unknown,
    files: { sketchDir: string } | undefined,
    options: RunSketchOptions,
    state: ExecutionState,
    run: RunToken,
  ): void {
    if (run.isStale()) {
      // A stopped or superseded run reports nothing and leaves the shared state alone.
      if (files) this.cleanupAbandonedSketchDir(files.sketchDir);
      return;
    }
    const errorMessage = err instanceof Error ? err.message : String(err);
    const errorType = err instanceof Error ? err.name : typeof err;
    this.logger.error(`Compile error or timeout (${errorType}, ${Buffer.byteLength(errorMessage)} diagnostic bytes)`);
    options.onCompileError?.(errorMessage);
    options.onExit?.(-1);
    state.processController.destroySockets();
    this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
  }

  /** Starts a new run on the state and supersedes any run still in flight. */
  private beginRun(state: ExecutionState): RunToken {
    state.runAbort?.abort();
    const abort = new AbortController();
    const generation = (state.runGeneration ?? 0) + 1;
    state.runAbort = abort;
    state.runGeneration = generation;
    state.terminationRequested = false;
    return {
      signal: abort.signal,
      isStale: () => abort.signal.aborted || state.runGeneration !== generation,
    };
  }

  /** Removes the sketch directory of a stale run without touching the shared state. */
  private cleanupAbandonedSketchDir(sketchDir: string): void {
    this.filesystemHelper.markTempDirForCleanup({
      currentSketchDir: sketchDir,
      isCompiling: false,
      pendingCleanup: false,
      cleanupRetries: new Map(),
      currentRegistryFile: null,
    });
  }

  /**
   * Initialize run state for a new execution
   */
  private initializeRunState(
    code: string,
    onOutput: (line: string, isComplete?: boolean) => void,
    onIORegistry?: (registry: IOPinRecord[], baudrate: number | undefined, reason?: string) => void,
    timeoutSec?: number,
    state?: ExecutionState,
  ): void {
    if (!state) return;

    // Same reading as the compiler's checks: comments do not count.
    state.baudrate = normalizeBaudrate(sketchSerialBaud(code) ?? 9600);

    const executionTimeout = normalizeSimulationTimeout(timeoutSec);
    this.logger.info(
      `🕐 runSketch called with timeoutSec=${timeoutSec}, using executionTimeout=${executionTimeout}s`,
    );
    this.logger.info(`Parsed baudrate: ${state.baudrate}`);

    state.pauseStartTime = null;
    state.totalPausedTime = 0;
    this.registryManager.reset();
    this.registryManager.setBaudrate(state.baudrate);
    state.messageQueue = [];
    state.outputBuffer = "";
    state.outputBufferIndex = 0;
    state.isSendingOutput = false;
    state.totalOutputBytes = 0;
    state.outputCollector = new OutputCollector(SANDBOX_CONFIG.maxOutputBytes);
    state.runtimeTextLimiter = new RuntimeTextLimiter();
    state.onOutputCallback = onOutput;
    state.ioRegistryCallback = onIORegistry;
  }

  /**
   * Prepare environment: write sketch files
   */
  private async prepareEnvironment(
    code: string,
    headers: Array<{ name: string; content: string }> = [],
    entryFile?: string,
  ): Promise<{ sketchDir: string; sketchFile: string; exeFile: string }> {
    const sketchId = randomUUID();
    return this.fileBuilder.build(code, sketchId, headers, entryFile);
  }

  /**
   * Perform compilation (local path only; Docker handles internally)
   */
  private async performCompilation(
    sketchFile: string,
    exeFile: string,
    opts: RunSketchOptions,
    state: ExecutionState,
  ): Promise<void> {
    // Delegate to extracted prepare-phase function
    const prepareContext: PrepareContext = {
      localCompiler: this.localCompiler,
      logger: this.logger,
      transitionTo: this.transitionTo.bind(this) as (state: ExecutionState, newState: SimulationState) => boolean,
    };
    await performCompilation(sketchFile, exeFile, opts, state, prepareContext);
  }

  /**
   * Setup simulation process: compile and spawn
   */
  private async setupSimulationProcess(
    files: { sketchDir: string; sketchFile: string; exeFile: string },
    callbacks: ExecutionCallbacks,
    opts: RunSketchOptions,
    state: ExecutionState,
    run: RunToken,
  ): Promise<void> {
    if (config.serverMode === "local") {
      await this.runLocal(files, callbacks, opts, state, run);
      return;
    }

    if (!state.dockerAvailable || !state.dockerImageBuilt) {
      throw new Error("Docker sandbox is unavailable");
    }

    await this.runDocker(files, callbacks, opts, state, run);
  }

  /**
   * Run in Docker container
   */
  private async runDocker(
    files: { sketchDir: string; sketchFile: string; exeFile: string },
    callbacks: ExecutionCallbacks,
    opts: RunSketchOptions,
    state: ExecutionState,
    run: RunToken,
  ): Promise<void> {
    const executionTimeout = normalizeSimulationTimeout(opts.timeoutSec);
    const containerName = `unosim-sandbox-${randomUUID()}`;

    const { onCompileError, onCompileSuccess, onExit } = opts;

    // ── Docker sandbox-start gating ───────────────────────────────────────────
    // Limit the number of simultaneous g++ compilations inside Docker containers
    // to prevent CPU starvation when many students start simulations at once.
    // The slot is released once [[RUNTIME_START]] is detected or on any error;
    // it limits startup pressure and does not limit steady-state simulations.
    const queueStartTime = Date.now();
    const releaseSemaphore = await getSandboxStartSemaphore().acquire(() => {
      opts.onCompileQueued?.();
    }, config.capacity.sandboxStartSlotTimeoutMs, run.signal, opts.context?.subject);
    const queueWaitTimeMs = Date.now() - queueStartTime;
    
    // Guard: abort if the simulation was stopped or the runner reused while we were waiting
    if (run.isStale() || state.processKilled || state.pendingCleanup || state.state === SimulationState.STOPPED) {
      releaseSemaphore();
      return;
    }
    state.currentContainerName = containerName;

    // Release wrapper – idempotent, called from startup callbacks or onClose
    let semaphoreReleased = false;
    const releaseOnce = () => {
      if (!semaphoreReleased) {
        semaphoreReleased = true;
        releaseSemaphore();
      }
    };

    // Track compile metrics
    const compileStartTime = Date.now();
    let compileTimedOut = false;
    
    // Release the startup slot as soon as the sandbox reaches runtime or errors,
    // freeing the slot for the next waiting start.
    const wrappedOnCompileSuccess = () => {
      compileMetricsTracker.recordCompileComplete(compileStartTime, queueWaitTimeMs, true, compileTimedOut);
      if (config.nodeEnv === "test" && config.capacityTestRunId) {
        sandboxStartWaitSamplesTracker.record(config.capacityTestRunId, queueWaitTimeMs);
      }
      releaseOnce();
      onCompileSuccess?.();
    };
    const wrappedOnCompileError = (err: string) => {
      compileMetricsTracker.recordCompileComplete(compileStartTime, queueWaitTimeMs, false, compileTimedOut);
      if (config.nodeEnv === "test" && config.capacityTestRunId) {
        sandboxStartWaitSamplesTracker.record(config.capacityTestRunId, queueWaitTimeMs);
      }
      releaseOnce();
      onCompileError?.(err);
    };

    let runtimeStarted = false;
    let resolveRuntimeStart: (started: boolean) => void = () => {};
    const runtimeStartPromise = new Promise<boolean>((resolve) => {
      resolveRuntimeStart = resolve;
    });
    const onRuntimeStart = () => {
      if (runtimeStarted || run.isStale() || state.processKilled || state.pendingCleanup || state.state === SimulationState.STOPPED) return;
      runtimeStarted = true;
      this.registryManager.enableWaitMode(config.timeouts.registryWaitModeAfterStartMs);
      this.transitionTo(state, SimulationState.RUNNING);
      resolveRuntimeStart(true);
    };

    try {
      // Start-Phase extrahiert: Docker-Command + Spawn + processStartTime.
      // RUNNING folgt erst beim [[RUNTIME_START]]-Marker.
      const dockerStartContext: DockerStartContext = {
        processController: state.processController,
        transitionTo: this.transitionTo.bind(this) as TransitionToFn,
      };
      const dockerStartParams: DockerStartParams = {
        sketchDir: files.sketchDir,
        containerName,
        labels: config.capacityTestRunId
          ? [`unosim.capacity-test-run-id=${config.capacityTestRunId}`]
          : undefined,
      };
      await runDockerStart(dockerStartParams, state, dockerStartContext);
      this.logger.info("🚀 Docker: Compile + Run in single container");

      const dockerState: DockerState = {
        isCompilePhase: { value: true },
        compileErrorBuffer: { value: "" },
        compileSuccessSent: { value: false },
        totalOutputBytes: { value: state.totalOutputBytes },
        processStartTime: state.processStartTime,
        stderrFallbackBuffer: state.stderrFallbackBuffer,
        runtimeOutputBuffer: { value: "" },
        flushTimer: state.flushTimer,
      };

      const dockerCallbacks = {
        onOutput: callbacks.onOutput,
        onPinState: callbacks.onPinState ?? (() => {}),
        onError: callbacks.onError,
      };

      state.processController.onError((err) => {
        this.logger.error(`Docker process error: ${err.message}`);
        callbacks.onError(`Docker process failed: ${err.message}`);
      });

      // Single close handler: state transition + cleanup.
      // Note: compile callbacks, batchers, and onExit are handled exclusively
      // by dockerManager.setupDockerHandlers → handleDockerExit to avoid
      // double invocation (which previously caused a double "stopped" event).
      // releaseOnce() here is a safety net for edge cases where the container
      // dies before emitting any compile output.
      state.processController.onClose((_code) => {
        if (!runtimeStarted) resolveRuntimeStart(false);
        releaseOnce();
        // stop() already removed this run's container; the state may belong to the next run.
        if (run.isStale()) return;
        this.transitionTo(state, SimulationState.STOPPED);
        if (state.flushTimer) {
          clearTimeout(state.flushTimer);
          state.flushTimer = null;
        }
        void cleanupExecutionContainer(state, {
          processExecutor: this.processExecutor,
          logger: this.logger,
        });
        this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
      });

      this.dockerManager.setupDockerHandlers(
        dockerCallbacks,
        dockerState,
        {
        flushBatchers: () => flushBatchers(state),
        flushMessageQueue: () => flushMessageQueue(state),
          getProcessKilled: () => state.processKilled,
          executionTimeout,
        },
        {
          onCompileError: wrappedOnCompileError,
          onCompileSuccess: wrappedOnCompileSuccess,
          onRuntimeStart,
          onExit,
        },
      );
      await runtimeStartPromise;
    } catch (err) {
      releaseOnce();
      if (run.isStale()) throw err;
      const isTimeout = err instanceof Error && err.message.includes("timeout");
      compileMetricsTracker.recordCompileComplete(compileStartTime, queueWaitTimeMs, false, isTimeout);
      this.logger.error(`Docker process spawn failed: ${err instanceof Error ? err.message : String(err)}`);
      this.transitionTo(state, SimulationState.STOPPED);
      state.processController.destroySockets();
      this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
      throw err;
    }
  }

  /**
   * Run locally (without Docker)
   */
  private async runLocal(
    files: { sketchDir: string; sketchFile: string; exeFile: string },
    callbacks: ExecutionCallbacks,
    opts: RunSketchOptions,
    state: ExecutionState,
    run: RunToken,
  ): Promise<void> {
    const executionTimeout = normalizeSimulationTimeout(opts.timeoutSec);
    const { onCompileError, onExit } = opts;
    
    // Track compile metrics for local execution (no queue wait)
    const queueWaitTimeMs = 0;
    const compileStartTime = Date.now();
    let compileTimedOut = false;

    try {
      state.isCompiling = true;
      await this.performCompilation(files.sketchFile, files.exeFile, opts, state);
      state.isCompiling = false;
      if (run.isStale()) {
        this.cleanupAbandonedSketchDir(files.sketchDir);
        return;
      }
      
      // Compile success
      compileMetricsTracker.recordCompileComplete(compileStartTime, queueWaitTimeMs, true, compileTimedOut);

      if (state.pendingCleanup || state.processKilled || state.state === SimulationState.STOPPED) {
        this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
        return;
      }

      // Start-Phase extrahiert: Process-Spawn + processStartTime + RUNNING-Transition
      const startContext: LocalStartContext = {
        processController: state.processController,
        transitionTo: this.transitionTo.bind(this) as TransitionToFn,
      };
      await runLocalStart(files.exeFile, state, startContext);

      // Compile time must not consume the initial registry wait budget.
      this.registryManager.enableWaitMode(config.timeouts.registryWaitModeAfterStartMs);
      
      // Stream-Phase: Event-Handler registrieren
      this.setupLocalHandlers(callbacks, onExit, executionTimeout, state);
    } catch (err) {
      if (run.isStale()) throw err;
      state.isCompiling = false;
      const isTimeout = err instanceof Error && err.message.includes("timeout");
      compileMetricsTracker.recordCompileComplete(compileStartTime, queueWaitTimeMs, false, isTimeout);
      if (onCompileError) onCompileError(err instanceof Error ? err.message : String(err));
      if (onExit) onExit(-1);
      this.transitionTo(state, SimulationState.STOPPED);
      state.processController.destroySockets();
      this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
      throw err;
    }
  }

  /**
   * Setup event handlers for local process
   */
  private setupLocalHandlers(
    callbacks: ExecutionCallbacks,
    onExit?: (code: number | null) => void,
    executionTimeout?: number,
    state?: ExecutionState,
  ): void {
    if (!state) return;

    scheduleExecutionTimeout(this.timeoutManager, executionTimeout, state, callbacks, {
      processExecutor: this.processExecutor,
      logger: this.logger,
    });

    state.processController.onStdout((data) => {
      const str = data.toString();
      const withinLimit = state.outputCollector?.append(str) ?? false;
      state.totalOutputBytes = state.outputCollector?.totalBytes ?? state.totalOutputBytes + str.length;
      if (!withinLimit) {
        state.processController.kill("SIGKILL"); // Trigger stop
        callbacks.onError("Output size limit exceeded");
        return;
      }

      const lines = str.split(/\r?\n/);
      lines.forEach((line) => {
        if (!line) return;
        const parsed = this.stderrParser.parseStderrLine(line, state.processStartTime);
        delegateParsedLineToStreamHandler(parsed, state, callbacks, {
          registryManager: this.registryManager,
          streamHandler: this.streamHandler,
        });
      });
    });

    const useFallbackParser = !state.processController.supportsStderrLineStreaming();
    state.stderrFallbackBuffer = "";

    state.processController.onStderr((data) => {
      if (useFallbackParser) {
        handleStderrFallbackData(data, state, callbacks, {
          registryManager: this.registryManager,
          streamHandler: this.streamHandler,
          stderrParser: this.stderrParser,
        });
      }
    });

    state.processController.onStderrLine((line) => {
      if (line.length === 0) return;
      const parsed = this.stderrParser.parseStderrLine(line, state.processStartTime);
      delegateParsedLineToStreamHandler(parsed, state, callbacks, {
        registryManager: this.registryManager,
        streamHandler: this.streamHandler,
      });
    });

    state.processController.onClose((code) => {
      const wasRunning = state.state === SimulationState.RUNNING;
      this.transitionTo(state, SimulationState.STOPPED);

      if (state.flushTimer) {
        clearTimeout(state.flushTimer);
        state.flushTimer = null;
      }

      if (state.stderrFallbackBuffer) {
        const buffered = state.stderrFallbackBuffer;
        state.stderrFallbackBuffer = "";
        if (buffered.trim()) {
          const parsed = this.stderrParser.parseStderrLine(buffered, state.processStartTime);
          delegateParsedLineToStreamHandler(parsed, state, callbacks, {
            registryManager: this.registryManager,
            streamHandler: this.streamHandler,
          });
        }
      }

      flushMessageQueue(state);

      if (wasRunning) {
        flushBatchers(state);
        if (state.serialOutputBatcher) {
          state.serialOutputBatcher.destroy();
          state.serialOutputBatcher = null;
        }
        if (state.pinStateBatcher) {
          state.pinStateBatcher.destroy();
          state.pinStateBatcher = null;
        }
      }

      if (state.ioRegistryCallback) {
        const finalRegistry = this.registryManager.getRegistry();
        if (finalRegistry.length > 0) {
          state.ioRegistryCallback([...finalRegistry], state.baudrate, "process-exit");
        }
      }

      if (!state.processKilled && onExit) onExit(code);
      this.filesystemHelper.markTempDirForCleanup(this.extractFilesystemState(state));
    });
  }

  /**
   * State transition (delegated from runner)
   */
  private transitionTo(state: ExecutionState, newState: SimulationState): boolean {
    if (!canTransition(state.state, newState)) return false;
    state.state = newState;
    return true;
  }

  /**
   * Extract filesystem state for delegation
   */
  private extractFilesystemState(state: ExecutionState) {
    return {
      currentSketchDir: state.currentSketchDir,
      isCompiling: state.isCompiling,
      pendingCleanup: state.pendingCleanup,
      cleanupRetries: new Map(),
      currentRegistryFile: null,
    };
  }
}
