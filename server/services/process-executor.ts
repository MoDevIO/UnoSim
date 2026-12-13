/**
 * ProcessExecutor – Centralized, secure process spawning service
 * 
 * Provides unified process execution with:
 * - Command whitelisting (security)
 * - Argument validation (injection prevention)
 * - Timeout management (resource protection)
 * - Unified logging
 * - Test mockability
 */

import { ChildProcess } from "node:child_process";
import { fqbnAllowlist } from "@shared/boards";
import { Logger } from "@shared/logger";
import { config } from "../config";
import { SKETCH_FILE_MACRO_PROPERTY } from "./compiler/library-build-flags";

/**
 * Extend globalThis for test process tracking
 * Note: spawnInstances is an implementation detail for test cleanup support
 */
declare global {
  var spawnInstances: ChildProcess[] | undefined;
}

interface ExecutionOptions {
  timeout?: number;          // ms, 0 = no timeout
  detached?: boolean;        // process group for killing subprocesses
  stdio?: "pipe" | "ignore" | "inherit";
  onData?: (data: Buffer) => void;  // for stdout/stderr capture
  onProcess?: (proc: ChildProcess) => void;  // for process lifecycle hooks (tests)
  maxOutputBytes?: number;   // combined captured raw stdout/stderr bytes
  env?: NodeJS.ProcessEnv;   // added to the inherited environment
}

/** The process was stopped because it exceeded `maxOutputBytes`; the output captured so far is kept. */
export class ProcessOutputLimitError extends Error {
  constructor(readonly maxOutputBytes: number) {
    super(`Process output limit exceeded (${maxOutputBytes} bytes)`);
    this.name = "ProcessOutputLimitError";
  }
}

/** The process was killed because it ran longer than `timeout`. */
export class ProcessTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`Process timeout after ${timeoutMs}ms`);
    this.name = "ProcessTimeoutError";
  }
}

interface ExecutionResult {
  code: number;
  stdout?: string;
  stderr?: string;
  error?: Error;
}

/**
 * The commands the backend may start. They run without a shell (`spawn`), so an argument cannot inject
 * another command; the rules below restrict what each command may do.
 */
const ALLOWED_COMMANDS: ReadonlySet<string> = new Set(["docker", "arduino-cli", "g++", "echo"]);

/** A flag of a Docker subcommand: a switch, or the pattern of the value that follows it. */
type DockerFlag = "switch" | RegExp;

interface DockerSubcommand {
  readonly flags: Readonly<Record<string, DockerFlag>>;
  /** Patterns of the positional arguments, in order; all are required. */
  readonly positionals: readonly RegExp[];
  /** `docker run`: everything after the image is the container's own command. */
  readonly commandAfterImage?: true;
}

const CONTAINER = /^[A-Za-z0-9][A-Za-z0-9_.-]*$/;
/** `[registry[:port]/]name[/name…][:tag][@sha256:digest]` */
const IMAGE = /^[a-z0-9][a-z0-9._-]*(:\d+)?(\/[a-z0-9._-]+)*(:[A-Za-z0-9._-]+)?(@sha256:[a-f0-9]{64})?$/;
/** Value of the owner label, e.g. `instance.<UNOSIM_INSTANCE_ID>` or `<host>:<pid>` (`sandboxOwner()`). */
const OWNER = "[A-Za-z0-9][A-Za-z0-9_.:-]{0,127}";

/**
 * Every Docker call the backend makes through this executor, with its exact flags (the simulation's
 * own `docker run` starts through the process controller). Anything else is refused.
 */
const DOCKER_SUBCOMMANDS: Readonly<Record<string, DockerSubcommand>> = {
  "--version": { flags: {}, positionals: [] },
  info: { flags: {}, positionals: [] },
  "image inspect": { flags: {}, positionals: [IMAGE] },
  pause: { flags: {}, positionals: [CONTAINER] },
  unpause: { flags: {}, positionals: [CONTAINER] },
  rm: { flags: { "-f": "switch" }, positionals: [CONTAINER] },
  ps: { flags: { "-aq": "switch", "--filter": new RegExp(String.raw`^label=unosim\.owner=${OWNER}$`) }, positionals: [] },
  "container ls": { flags: { "--all": "switch", "--quiet": "switch", "--filter": /^name=[A-Za-z0-9_.-]+$/ }, positionals: [] },
  // The compile container (DockerCommandBuilder.buildCompileSandboxCommand).
  run: {
    flags: {
      "--rm": "switch",
      "--read-only": "switch",
      "--name": CONTAINER,
      "--label": new RegExp(String.raw`^unosim\.(owner=${OWNER}|capacity-test-run-id=[A-Za-z0-9_-]+)$`),
      "--network": /^none$/,
      "--memory": /^\d+m$/,
      "--memory-swap": /^\d+m$/,
      "--cpus": /^\d+(\.\d+)?$/,
      "--pids-limit": /^\d+$/,
      "--user": /^\d+(:\d+)?$/,
      "--security-opt": /^no-new-privileges$/,
      "--cap-drop": /^ALL$/,
      "--tmpfs": /^\/tmp:rw,nosuid,nodev,noexec,mode=1777,size=\d+m$/,
      "-v": /^[^:]+:[^:]+:ro$/,
      "--env": /^(HOME|PATH)=[A-Za-z0-9/:._-]+$/,
    },
    positionals: [IMAGE],
    commandAfterImage: true,
  },
};

/** The listed subcommand an argument list starts with, and the index of its first own argument. */
function listedDockerSubcommand(args: readonly string[]): { name: string; subcommand: DockerSubcommand; firstArg: number } {
  const twoWords = (args[0] === "image" || args[0] === "container") && args.length > 1;
  const name = twoWords ? `${args[0]} ${args[1]}` : (args[0] ?? "");
  const subcommand = DOCKER_SUBCOMMANDS[name];
  if (!subcommand) throw new Error(`Docker call not allowed: ${name || "(none)"}`);
  return { name, subcommand, firstArg: twoWords ? 2 : 1 };
}

/** Checks the flag at `index` and, for a flag with a value, the value; returns the index after both. */
function nextAfterListedFlag(name: string, subcommand: DockerSubcommand, args: readonly string[], index: number): number {
  const flag = subcommand.flags[args[index]];
  if (flag === undefined) throw new Error(`Docker ${name}: flag not allowed: ${args[index]}`);
  if (flag === "switch") return index + 1;
  const value = args[index + 1];
  if (value === undefined || !flag.test(value)) throw new Error(`Docker ${name} ${args[index]}: value not allowed: ${value ?? "(none)"}`);
  return index + 2;
}

/** Refuses a Docker call that is not in `DOCKER_SUBCOMMANDS` exactly: subcommand, flags, values and arguments. */
function requireListedDockerCall(args: readonly string[]): void {
  const { name, subcommand, firstArg } = listedDockerSubcommand(args);
  let positional = 0;
  let index = firstArg;
  while (index < args.length) {
    if (args[index].startsWith("-")) {
      index = nextAfterListedFlag(name, subcommand, args, index);
      continue;
    }
    if (!subcommand.positionals[positional]?.test(args[index])) throw new Error(`Docker ${name}: argument not allowed: ${args[index]}`);
    positional++;
    if (subcommand.commandAfterImage && positional === subcommand.positionals.length) return;
    index++;
  }
  if (positional < subcommand.positionals.length) throw new Error(`Docker ${name}: argument missing`);
}

/** `echo` only checks that a process can be started (the mocked compile in tests). */
function requireEchoProbe(args: readonly string[]): void {
  if (args.length > 1 || (args.length === 1 && args[0] !== "test")) throw new Error("echo is allowed only as `echo` or `echo test`");
}

/** `arduino-cli compile --fqbn <x>`: x must be the FQBN of a board in the catalog (plan P2.2). */
function requireCatalogFqbn(args: string[]): void {
  const index = args.indexOf("--fqbn");
  if (index === -1) return;
  const fqbn = args[index + 1] ?? "";
  if (!fqbnAllowlist().includes(fqbn)) throw new Error(`FQBN is not in the board catalog: ${fqbn}`);
}

const valueAfter = (args: string[], flag: string) => args.filter((_, index) => args[index - 1] === flag);

/** `--build-property`: only the fixed `__FILE__` property of project libraries (SSOT Libraries §10). */
function requireKnownBuildProperties(args: string[]): void {
  const unknown = valueAfter(args, "--build-property").find((value) => value !== SKETCH_FILE_MACRO_PROPERTY);
  if (unknown !== undefined) throw new Error(`Build property is not allowed: ${unknown}`);
}

/**
 * `docker run` of the compile sandbox image (plan P2.4, 4.10) must be isolated:
 * no network, immutable root, no capabilities, no privilege gain, and only
 * read-only bind mounts. Defense in depth behind DockerCommandBuilder.
 */
function requireIsolatedCompileContainer(args: string[]): void {
  if (args[0] !== "run" || !args.includes(config.compilation.sandbox.image)) return;
  const isolated = valueAfter(args, "--network").join(",") === "none"
    && args.includes("--read-only")
    && valueAfter(args, "--cap-drop").includes("ALL")
    && valueAfter(args, "--security-opt").includes("no-new-privileges")
    && valueAfter(args, "-v").every((mount) => mount.endsWith(":ro"))
    && !args.some((arg) => arg === "--privileged" || arg.startsWith("--volume") || arg.startsWith("--mount") || arg.includes("docker.sock"));
  if (!isolated) throw new Error("Compile sandbox container is not isolated");
}

/** Refuses a command that is not allowed, or allowed arguments it may not take. */
function validateCommand(command: string, args: string[]): void {
  if (!ALLOWED_COMMANDS.has(command)) {
    throw new Error(`Command not whitelisted: ${command}`);
  }
  if (command === "docker") {
    // First the isolation of the compile container, so its refusal names what is missing.
    requireIsolatedCompileContainer(args);
    requireListedDockerCall(args);
  }
  if (command === "echo") requireEchoProbe(args);
  if (command === "arduino-cli") requireCatalogFqbn(args);
  if (command === "arduino-cli" || command === "docker") requireKnownBuildProperties(args);
}

export class ProcessExecutor {
  private readonly logger = new Logger("ProcessExecutor");
  private readonly activeExecutions = new Map<ChildProcess, boolean>();
  private stopGeneration = 0;

  /**
   * Execute a process with strict validation and timeout management
   */
  async execute(
    command: string,
    args: string[],
    options: ExecutionOptions = {},
  ): Promise<ExecutionResult> {
    // Validate command and arguments
    validateCommand(command, args);

    const {
      timeout = config.timeouts.processExecutionDefaultMs,
      detached = false,
      stdio = "pipe",
      onData,
      onProcess,
      maxOutputBytes = config.sandbox.resources.maxOutputBytes,
      env,
    } = options;
    if (!Number.isSafeInteger(maxOutputBytes) || maxOutputBytes < 1) {
      throw new RangeError("maxOutputBytes must be a positive safe integer");
    }

    // Stop also owns requests waiting for the import, before a child exists.
    const generation = this.stopGeneration;
    // Dynamic import for test mockability
    const { spawn } = await import("node:child_process");
    if (generation !== this.stopGeneration) {
      return { code: -1, error: new Error("Process execution cancelled before spawn") };
    }

    return new Promise((resolve) => {
      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let settled = false;
      let activeTimeout: NodeJS.Timeout | null = null;
      let capturedBytes = 0;
      let outputError: Error | undefined;

      const proc = spawn(command, args, {
        stdio: [stdio === "pipe" ? "ignore" : stdio, stdio, stdio],
        detached,
        shell: false, // Critical security: never use shell
        ...(env ? { env: { ...process.env, ...env } } : {}),
      });

      this.activeExecutions.set(proc, detached);

      const capture = (data: Buffer, stream: "stdout" | "stderr") => {
        if (settled || outputError || timedOut) return;
        const remaining = maxOutputBytes - capturedBytes;
        const chunk = data.subarray(0, remaining);
        capturedBytes += chunk.byteLength;
        if (stream === "stdout") stdout += chunk.toString();
        else stderr += chunk.toString();
        if (chunk.byteLength > 0 && onData) onData(chunk);
        if (data.byteLength > remaining) {
          outputError = new ProcessOutputLimitError(maxOutputBytes);
          this.signalProcess(proc, detached, "SIGKILL");
        }
      };
      const onStdout = (data: Buffer) => capture(data, "stdout");
      const onStderr = (data: Buffer) => capture(data, "stderr");

      const cleanup = () => {
        settled = true;
        if (activeTimeout) clearTimeout(activeTimeout);
        activeTimeout = null;
        this.activeExecutions.delete(proc);
        proc.stdout?.off?.("data", onStdout);
        proc.stderr?.off?.("data", onStderr);
      };

      // Track in global spawnInstances for test cleanup (Vitest pattern)
      const spawnInstances = globalThis.spawnInstances;
      if (spawnInstances && Array.isArray(spawnInstances)) {
        spawnInstances.push(proc);
      }

      // Allow caller to instrument the process (test mocks)
      if (onProcess) {
        try {
          onProcess(proc);
        } catch {}
      }

      // Capture output
      if (stdio === "pipe") {
        if (proc.stdout) {
          proc.stdout.on("data", onStdout);
        }
        if (proc.stderr) {
          proc.stderr.on("data", onStderr);
        }
      }

      // Set timeout if requested
      if (timeout > 0) {
        activeTimeout = setTimeout(() => {
          timedOut = true;
          this.signalProcess(proc, detached, "SIGKILL");
        }, timeout);
      }

      // Handle process completion
      proc.on("close", (code: number | null) => {
        if (settled) return;
        cleanup();

        const result: ExecutionResult = {
          code: outputError && code === 0 ? 1 : (code ?? -1),
          stdout: stdio === "pipe" ? stdout : undefined,
          stderr: stdio === "pipe" ? stderr : undefined,
        };

        if (outputError) {
          result.error = outputError;
          this.logger.warn(`${command} exceeded its output limit (${maxOutputBytes} bytes)`);
        } else if (timedOut) {
          result.error = new ProcessTimeoutError(timeout);
          this.logger.warn(`${command} timed out: ${result.error.message}`);
        } else if (code !== 0) {
          result.error = new Error(`${command} exit code ${code}`);
          this.logger.warn(`${command} failed with exit code ${code} (${Buffer.byteLength(stderr)} stderr bytes)`);
        }

        resolve(result);
      });

      proc.on("error", (err: Error) => {
        if (settled) return;
        cleanup();
        const errorCode = "code" in err && typeof err.code === "string" ? `, ${err.code}` : "";
        this.logger.error(`${command} process error (${err.name}${errorCode})`);
        resolve({
          code: -1,
          error: err,
          stdout: stdio === "pipe" ? stdout : undefined,
          stderr: stdio === "pipe" ? stderr : undefined,
        });
      });
    });
  }

  /**
   * Signal every execution owned by this executor (for cleanup during stop()).
   * Each deadline remains armed until its process finishes.
   */
  kill(signal: string | number = "SIGKILL"): void {
    this.stopGeneration += 1;
    for (const [proc, detached] of this.activeExecutions) {
      this.signalProcess(proc, detached, signal);
    }
  }

  private signalProcess(proc: ChildProcess, detached: boolean, signal: string | number): void {
    try {
      if (detached && proc.pid) process.kill(-proc.pid, signal as NodeJS.Signals);
      else proc.kill(signal as NodeJS.Signals);
    } catch (err) {
      this.logger.warn(`Failed to kill process: ${err}`);
    }
  }

  /**
   * Check if a process is currently running
   */
  get isBusy(): boolean {
    return this.activeExecutions.size > 0;
  }
}
