/**
 * Tests for DockerManager.setupDockerTimeout()
 *
 * Verifies:
 *  - Security regression: executionTimeout=0 must fall back to the finite
 *    60-second default; untrusted clients cannot request infinite execution.
 *  - Positive value is forwarded correctly to the timeout manager.
 *  - Undefined falls back to SANDBOX_CONFIG.maxExecutionTimeSec (60 s).
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DockerManager } from "../../../../server/services/sandbox/docker-manager";
import type { IProcessController } from "../../../../server/services/process-controller";
import type { ArduinoOutputParser } from "../../../../server/services/arduino-output-parser";
import type { SimulationTimeoutManager } from "../../../../server/services/simulation-timeout-manager";

// ─── minimal stubs ──────────────────────────────────────────────────────────

function makeProcessController(): IProcessController {
  return {
    spawn: vi.fn(),
    kill: vi.fn(),
    onClose: vi.fn(),
    onError: vi.fn(),
    onStdout: vi.fn(),
    onStderr: vi.fn(),
    onStdoutLine: vi.fn(),
    onStderrLine: vi.fn(),
    supportsStderrLineStreaming: vi.fn(() => false),
    writeStdin: vi.fn(),
    clearListeners: vi.fn(),
    destroySockets: vi.fn(),
    hasProcess: vi.fn(() => false),
    pid: undefined,
  } as unknown as IProcessController;
}

function makeStderrParser(): ArduinoOutputParser {
  return {
    parseStderrLine: vi.fn(() => ({ type: "unknown", line: "" })),
  } as unknown as ArduinoOutputParser;
}

function makeTimeoutManager(): SimulationTimeoutManager {
  return {
    schedule: vi.fn(),
    pause: vi.fn(),
    resume: vi.fn(),
    clear: vi.fn(),
    isTimeoutActive: vi.fn(() => false),
  } as unknown as SimulationTimeoutManager;
}

function makeDockerRuntimeState() {
  return {
    isCompilePhase: { value: true },
    compileErrorBuffer: { value: "" },
    compileSuccessSent: { value: false },
    totalOutputBytes: { value: 0 },
    processStartTime: 1000,
    stderrFallbackBuffer: "",
    runtimeOutputBuffer: { value: "" },
    flushTimer: null,
  };
}
const noop = () => {};
const mockCallbacks = {
  onOutput: vi.fn(),
  onPinState: vi.fn(),
  onError: vi.fn(),
};

// ─── tests ───────────────────────────────────────────────────────────────────

describe("DockerManager.setupDockerTimeout", () => {
  let timeoutManager: ReturnType<typeof makeTimeoutManager>;
  let manager: DockerManager;

  beforeEach(() => {
    vi.useFakeTimers();
    timeoutManager = makeTimeoutManager();
    manager = new DockerManager(
      makeProcessController(),
      makeStderrParser(),
      timeoutManager,
      noop as any,
    );
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  // ── Finite timeout regression test ───────────────────────────────────────

  it("normalizes executionTimeout=0 to the finite default", () => {
    manager.setupDockerTimeout(0, mockCallbacks);

    expect(timeoutManager.schedule).toHaveBeenCalledWith(60_000, expect.any(Function));
  });

  // ── Correct forwarding of user-configured positive values ────────────────

  it("schedules a timer at the given executionTimeout (5 s)", () => {
    manager.setupDockerTimeout(5, mockCallbacks);

    expect(timeoutManager.schedule).toHaveBeenCalledOnce();
    const [ms] = (timeoutManager.schedule as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(ms).toBe(5_000);
  });

  it("schedules a timer at the given executionTimeout (30 s)", () => {
    manager.setupDockerTimeout(30, mockCallbacks);

    expect(timeoutManager.schedule).toHaveBeenCalledOnce();
    const [ms] = (timeoutManager.schedule as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(ms).toBe(30_000);
  });

  // ── Undefined falls back to the sandbox default ──────────────────────────

  it("falls back to maxExecutionTimeSec (60 s) when executionTimeout is undefined", () => {
    manager.setupDockerTimeout(undefined, mockCallbacks);

    expect(timeoutManager.schedule).toHaveBeenCalledOnce();
    const [ms] = (timeoutManager.schedule as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(ms).toBe(60_000);
  });

  // ── Timeout callback kills the process and emits the message ─────────────

  it("timeout callback kills the process and emits the timeout serial message", () => {
    const processController = makeProcessController();
    const mgr = new DockerManager(
      processController,
      makeStderrParser(),
      timeoutManager,
      noop as any,
    );
    const onOutput = vi.fn();

    mgr.setupDockerTimeout(10, { ...mockCallbacks, onOutput });

    // Retrieve the callback passed to schedule and invoke it directly
    const [[, callback]] = (timeoutManager.schedule as ReturnType<typeof vi.fn>).mock.calls;
    callback();

    expect(processController.kill).toHaveBeenCalledWith("SIGKILL");
    expect(onOutput).toHaveBeenCalledWith(
      expect.stringContaining("Simulation timeout"),
      true,
    );
  });
});

describe("DockerManager output budget", () => {
  it("kills the process when combined output exceeds the limit", () => {
    const processController = makeProcessController();
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      makeTimeoutManager(),
      noop as any,
    );
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    const stderrHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    vi.mocked(processController.onStderr).mockImplementation((handler) => {
      stderrHandlers.push(handler as (data: Buffer) => void);
    });
    const state = {
      isCompilePhase: { value: false },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 100 * 1024 * 1024 - 2 },
      stderrFallbackBuffer: "",
    };
    const callbacks = { ...mockCallbacks, onError: vi.fn() };
    manager.setupStdoutHandler(callbacks, state);
    manager.setupStderrHandlers(callbacks, state);
    stdoutHandlers[0]?.(Buffer.from("é"));
    stderrHandlers[0]?.(Buffer.from("x"));

    expect(processController.kill).toHaveBeenCalledWith("SIGKILL");
    expect(callbacks.onError).toHaveBeenCalledWith("Output size limit exceeded");
  });

  it("keeps gcc diagnostics out of serial output until the runtime sentinel", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      makeTimeoutManager(),
      (parsed, callbacks) => {
        if (parsed.type === "text") callbacks.onError(parsed.line);
      },
    );
    const onError = vi.fn();
    const onCompileSuccess = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
    };

    manager.setupStdoutHandler({ ...mockCallbacks, onError }, state, onCompileSuccess);
    stdoutHandlers[0]?.(Buffer.from("/sandbox/sketch.cpp:1:10: fatal error: header_1: No such file or directory\n"));

    expect(onError).not.toHaveBeenCalled();
    expect(onCompileSuccess).not.toHaveBeenCalled();
    expect(state.isCompilePhase.value).toBe(true);
    expect(state.compileErrorBuffer.value).toContain("fatal error: header_1: No such file or directory");
  });

  it("emits a simulation build error and no success when Docker exits during compile", () => {
    const manager = new DockerManager(
      makeProcessController(),
      makeStderrParser(),
      makeTimeoutManager(),
      noop as any,
    );
    const onCompileError = vi.fn();
    const onCompileSuccess = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "/sandbox/sketch.cpp:1:10: fatal error: header_1: No such file or directory\n" },
      compileSuccessSent: { value: false },
      stderrFallbackBuffer: "",
      processStartTime: 1000,
    };

    manager.handleDockerExit(
      mockCallbacks,
      state,
      1,
      { flushBatchers: vi.fn(), flushMessageQueue: vi.fn(), getProcessKilled: () => false },
      { onCompileError, onCompileSuccess, onExit: vi.fn() },
    );

    expect(onCompileError).toHaveBeenCalledWith(expect.stringContaining("sketch.ino:1:10: fatal error: header_1"));
    expect(onCompileSuccess).not.toHaveBeenCalled();
  });

  it("handles a sentinel split across stdout chunks and preserves immediate runtime output", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const parsedLines: string[] = [];
    const manager = new DockerManager(
      processController,
      { parseStderrLine: vi.fn((line: string) => ({ type: "text", line })) } as any,
      makeTimeoutManager(),
      (parsed) => {
        if (parsed.type === "text") parsedLines.push(parsed.line);
      },
    );
    const onCompileSuccess = vi.fn();
    const onRuntimeStart = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
    };

    manager.setupStdoutHandler({ ...mockCallbacks, onError: vi.fn() }, state, onCompileSuccess, onRuntimeStart);
    stdoutHandlers[0]?.(Buffer.from("gcc warning before sentinel\n[[RUNTIME_"));
    expect(state.isCompilePhase.value).toBe(true);
    expect(onCompileSuccess).not.toHaveBeenCalled();
    expect(onRuntimeStart).not.toHaveBeenCalled();

    stdoutHandlers[0]?.(Buffer.from("START]]\nruntime output\n"));

    expect(state.isCompilePhase.value).toBe(false);
    expect(onCompileSuccess).toHaveBeenCalledOnce();
    expect(onRuntimeStart).toHaveBeenCalledOnce();
    expect(parsedLines).toEqual(["runtime output"]);

    stdoutHandlers[0]?.(Buffer.from("[[RUNTIME_START]]\nsecond runtime output\n"));

    expect(onCompileSuccess).toHaveBeenCalledOnce();
    expect(parsedLines).toEqual(["runtime output", "second runtime output"]);
  });

  it("keeps the serial lines that stderr delivers before stdout shows the runtime sentinel", () => {
    const processController = makeProcessController();
    vi.mocked(processController.supportsStderrLineStreaming).mockReturnValue(true);
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    const stderrLineHandlers: Array<(line: string) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    vi.mocked(processController.onStderrLine).mockImplementation((handler) => {
      stderrLineHandlers.push(handler as (line: string) => void);
    });
    const handled: string[] = [];
    const parser = {
      parseStderrLine: vi.fn((line: string) =>
        line.startsWith("[[SERIAL") ? { type: "serial_event", timestamp: 0, data: line } : { type: "text", line }),
    } as unknown as ArduinoOutputParser;
    const manager = new DockerManager(
      processController,
      parser,
      makeTimeoutManager(),
      (parsed) => {
        handled.push(parsed.type === "serial_event" ? `serial:${parsed.data}` : `text:${(parsed as { line: string }).line}`);
      },
    );
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
      stderrFallbackBuffer: "",
    };
    manager.setupStdoutHandler({ ...mockCallbacks, onError: vi.fn() }, state);
    manager.setupStderrHandlers({ ...mockCallbacks, onError: vi.fn() }, state);

    // The program's first serial lines and a Docker warning arrive on stderr; the sentinel on stdout comes later.
    stderrLineHandlers[0]?.("[[SERIAL_EVENT:000000]]");
    stderrLineHandlers[0]?.("WARNING: Your kernel does not support swap limit capabilities");
    stderrLineHandlers[0]?.("[[SERIAL_EVENT:000001]]");
    expect(handled).toEqual([]);

    stdoutHandlers[0]?.(Buffer.from("compiler noise\n[[RUNTIME_START]]\n"));

    // Protocol lines are replayed in order; the plain text of the compile phase stays out, as before.
    expect(handled).toEqual(["serial:[[SERIAL_EVENT:000000]]", "serial:[[SERIAL_EVENT:000001]]"]);

    stderrLineHandlers[0]?.("[[SERIAL_EVENT:000002]]");
    expect(handled.at(-1)).toBe("serial:[[SERIAL_EVENT:000002]]");
  });

  it("does not switch on an embedded or indented marker-like compiler line", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const onCompileSuccess = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
    };
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      makeTimeoutManager(),
      noop as any,
    );

    manager.setupStdoutHandler({ ...mockCallbacks, onError: vi.fn() }, state, onCompileSuccess);
    stdoutHandlers[0]?.(Buffer.from("note: [[RUNTIME_START]] is only text\n  [[RUNTIME_START]]\n"));

    expect(state.isCompilePhase.value).toBe(true);
    expect(onCompileSuccess).not.toHaveBeenCalled();
  });

  it("does not emit compile success when no sentinel arrives", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const onCompileSuccess = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
    };
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      makeTimeoutManager(),
      noop as any,
    );

    manager.setupStdoutHandler({ ...mockCallbacks, onError: vi.fn() }, state, onCompileSuccess);
    stdoutHandlers[0]?.(Buffer.from("fatal error: missing header\n"));

    expect(state.isCompilePhase.value).toBe(true);
    expect(onCompileSuccess).not.toHaveBeenCalled();
  });

  it("does not emit a runtime-start signal when Docker exits without the sentinel", () => {
    const manager = new DockerManager(
      makeProcessController(),
      makeStderrParser(),
      makeTimeoutManager(),
      noop as any,
    );
    const onCompileSuccess = vi.fn();
    const onRuntimeStart = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "compiler output" },
      compileSuccessSent: { value: false },
      stderrFallbackBuffer: "",
    };

    manager.handleDockerExit(
      mockCallbacks,
      state,
      0,
      { flushBatchers: vi.fn(), flushMessageQueue: vi.fn(), getProcessKilled: () => false },
      { onCompileSuccess, onRuntimeStart, onExit: vi.fn() },
    );

    expect(onCompileSuccess).toHaveBeenCalledOnce();
    expect(onRuntimeStart).not.toHaveBeenCalled();
  });
});


describe("DockerManager incremental runtime marker parsing", () => {
  function createHarness() {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const parsedLines: string[] = [];
    const manager = new DockerManager(
      processController,
      { parseStderrLine: vi.fn((line: string) => ({ type: "text", line })) } as any,
      makeTimeoutManager(),
      (parsed) => {
        if (parsed.type === "text") parsedLines.push(parsed.line);
      },
    );
    const onCompileSuccess = vi.fn();
    const onRuntimeStart = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
      runtimeOutputBuffer: { value: "" },
    };
    manager.setupStdoutHandler(
      { ...mockCallbacks, onError: vi.fn() },
      state,
      onCompileSuccess,
      onRuntimeStart,
    );
    return { stdout: (chunk: string) => stdoutHandlers[0]?.(Buffer.from(chunk)), parsedLines, onCompileSuccess, onRuntimeStart, state };
  }

  it("accepts a complete marker and preserves multiple runtime lines in one chunk", () => {
    const harness = createHarness();

    harness.stdout("[[RUNTIME_START]]\nfirst\nsecond\n");

    expect(harness.state.isCompilePhase.value).toBe(false);
    expect(harness.onCompileSuccess).toHaveBeenCalledOnce();
    expect(harness.onRuntimeStart).toHaveBeenCalledOnce();
    expect(harness.parsedLines).toEqual(["first", "second"]);
  });

  it("accepts IO_REGISTRY_START immediately followed by RUNTIME_START in one chunk", () => {
    const harness = createHarness();

    harness.stdout("[[IO_REGISTRY_START]][[RUNTIME_START]]\nready\n");

    expect(harness.state.isCompilePhase.value).toBe(false);
    expect(harness.onRuntimeStart).toHaveBeenCalledOnce();
    expect(harness.parsedLines).toEqual(["ready"]);
  });

  it("accepts a runtime marker followed immediately by ordinary output", () => {
    const harness = createHarness();

    harness.stdout("[[RUNTIME_START]]serial");

    expect(harness.state.isCompilePhase.value).toBe(false);
    expect(harness.parsedLines).toEqual([]);
    harness.stdout("\n");

    expect(harness.parsedLines).toEqual(["serial"]);
  });

  it("filters rapid repeated runtime markers without losing adjacent output", () => {
    const harness = createHarness();

    harness.stdout("[[RUNTIME_START]]\n[[RUNTIME_START]]\nserial\n");

    expect(harness.onRuntimeStart).toHaveBeenCalledOnce();
    expect(harness.parsedLines).toEqual(["serial"]);
  });

  it("handles arbitrary marker and output chunk boundaries without duplication", () => {
    const harness = createHarness();

    for (const chunk of [
      "compiler warning\n[[RUNTIME_",
      "START]]\npart",
      "ial\nsecond\n",
    ]) {
      harness.stdout(chunk);
    }

    expect(harness.state.isCompilePhase.value).toBe(false);
    expect(harness.parsedLines).toEqual(["partial", "second"]);
  });

  it("preserves ordinary compiler output before a split marker", () => {
    const harness = createHarness();

    harness.stdout("warning line\n[[RUNTIME");
    expect(harness.state.isCompilePhase.value).toBe(true);
    harness.stdout("_START]]\nrun\n");

    expect(harness.state.compileErrorBuffer.value).toBe("warning line\n");
    expect(harness.parsedLines).toEqual(["run"]);
  });
});


describe("DockerManager runtime timeout boundary", () => {
  it("keeps the startup watchdog during compile and starts execution timeout once at RUNTIME_START", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const timeoutManager = makeTimeoutManager();
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      timeoutManager,
      noop as any,
    );
    const callbacks = { ...mockCallbacks, onError: vi.fn() };
    const runtimeStart = vi.fn();

    manager.setupDockerHandlers(
      callbacks,
      makeDockerRuntimeState(),
      {
        flushBatchers: vi.fn(),
        flushMessageQueue: vi.fn(),
        getProcessKilled: () => false,
        executionTimeout: 10,
      },
      { onRuntimeStart: runtimeStart },
    );

    expect(timeoutManager.schedule).toHaveBeenCalledWith(60_000, expect.any(Function));
    stdoutHandlers[0]?.(Buffer.from("slow compile output\n[[RUNTIME_"));
    expect(timeoutManager.schedule).toHaveBeenCalledTimes(1);

    stdoutHandlers[0]?.(Buffer.from("START]]\n"));

    expect(timeoutManager.schedule).toHaveBeenCalledTimes(2);
    expect(timeoutManager.schedule).toHaveBeenLastCalledWith(10_000, expect.any(Function));
    expect(runtimeStart).toHaveBeenCalledOnce();

    stdoutHandlers[0]?.(Buffer.from("[[RUNTIME_START]]\n"));
    expect(timeoutManager.schedule).toHaveBeenCalledTimes(2);
  });

  it("uses the startup watchdog callback before runtime and the simulation callback after runtime", () => {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const timeoutManager = makeTimeoutManager();
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      timeoutManager,
      noop as any,
    );
    const callbacks = { ...mockCallbacks, onError: vi.fn() };

    manager.setupDockerHandlers(
      callbacks,
      makeDockerRuntimeState(),
      {
        flushBatchers: vi.fn(),
        flushMessageQueue: vi.fn(),
        getProcessKilled: () => false,
        executionTimeout: 10,
      },
      {},
    );

    const startupTimeout = vi.mocked(timeoutManager.schedule).mock.calls[0]?.[1] as (() => void) | undefined;
    startupTimeout?.();
    expect(processController.kill).toHaveBeenCalledWith("SIGKILL");
    expect(callbacks.onOutput).toHaveBeenCalledWith(expect.stringContaining("Sandbox startup timeout"), true);

    vi.mocked(processController.kill).mockClear();
    callbacks.onOutput.mockClear();
    stdoutHandlers[0]?.(Buffer.from("[[RUNTIME_START]]\n"));
    const runtimeTimeout = vi.mocked(timeoutManager.schedule).mock.calls[1]?.[1] as (() => void) | undefined;
    runtimeTimeout?.();
    expect(processController.kill).toHaveBeenCalledWith("SIGKILL");
    expect(callbacks.onOutput).toHaveBeenCalledWith("--- Simulation timeout (10s) ---", true);
  });

  it("clears startup or runtime timeout when Docker exits", () => {
    const processController = makeProcessController();
    const closeHandlers: Array<(code: number | null) => void> = [];
    vi.mocked(processController.onClose).mockImplementation((handler) => {
      closeHandlers.push(handler as (code: number | null) => void);
    });
    const timeoutManager = makeTimeoutManager();
    const manager = new DockerManager(
      processController,
      makeStderrParser(),
      timeoutManager,
      noop as any,
    );

    manager.setupDockerHandlers(
      { ...mockCallbacks, onError: vi.fn() },
      makeDockerRuntimeState(),
      {
        flushBatchers: vi.fn(),
        flushMessageQueue: vi.fn(),
        getProcessKilled: () => false,
        executionTimeout: 10,
      },
      {},
    );

    closeHandlers[0]?.(0);
    expect(timeoutManager.clear).toHaveBeenCalledOnce();
  });
});

describe("DockerManager bounded compile diagnostics", () => {
  function createCompileHarness() {
    const processController = makeProcessController();
    const stdoutHandlers: Array<(data: Buffer) => void> = [];
    vi.mocked(processController.onStdout).mockImplementation((handler) => {
      stdoutHandlers.push(handler as (data: Buffer) => void);
    });
    const parsedLines: string[] = [];
    const manager = new DockerManager(
      processController,
      { parseStderrLine: vi.fn((line: string) => ({ type: "text", line })) } as any,
      makeTimeoutManager(),
      (parsed) => {
        if (parsed.type === "text") parsedLines.push(parsed.line);
      },
    );
    const onRuntimeStart = vi.fn();
    const state = {
      isCompilePhase: { value: true },
      compileErrorBuffer: { value: "" } as { value: string; omittedChars?: number },
      compileSuccessSent: { value: false },
      totalOutputBytes: { value: 0 },
      processStartTime: 1000,
      runtimeOutputBuffer: { value: "" },
      stderrFallbackBuffer: "",
    };
    manager.setupStdoutHandler({ ...mockCallbacks, onError: vi.fn() }, state, vi.fn(), onRuntimeStart);
    const stdout = (chunk: string | Buffer) => stdoutHandlers[0]?.(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
    return { manager, stdout, parsedLines, onRuntimeStart, state };
  }

  it("scans a flood of marker-like compiler output in linear time with a bounded buffer", () => {
    const harness = createCompileHarness();
    const nearMiss = " [[RUNTIME_START]]";
    const chunk = Buffer.from(nearMiss.repeat(Math.ceil(65_536 / nearMiss.length)));
    const startedAt = performance.now();
    for (let sent = 0; sent < 16 * 1024 * 1024; sent += chunk.length) harness.stdout(chunk);
    harness.stdout("\n[[RUNTIME_START]]\nready\n");
    const elapsedMs = performance.now() - startedAt;

    // The old full-buffer rescan needed several seconds for 16 MiB.
    expect(elapsedMs).toBeLessThan(1_500);
    expect(harness.state.compileErrorBuffer.value.length).toBeLessThanOrEqual(256 * 1024);
    expect(harness.state.compileErrorBuffer.omittedChars).toBeGreaterThan(15 * 1024 * 1024);
    expect(harness.onRuntimeStart).toHaveBeenCalledOnce();
    expect(harness.parsedLines).toEqual(["ready"]);
  });

  it("reports a truncated compile error instead of the whole diagnostic flood", () => {
    const harness = createCompileHarness();
    const line = "/sandbox/sketch.cpp:3:1: error: expected ';' before '}' token\n";
    const chunk = line.repeat(1_000);
    for (let index = 0; index < 100; index += 1) harness.stdout(chunk);
    const onCompileError = vi.fn();

    harness.manager.handleDockerExit(
      mockCallbacks,
      harness.state,
      1,
      { flushBatchers: vi.fn(), flushMessageQueue: vi.fn(), getProcessKilled: () => false },
      { onCompileError, onExit: vi.fn() },
    );

    const reported = onCompileError.mock.calls[0]?.[0] as string;
    expect(reported.length).toBeLessThan(260 * 1024);
    expect(reported).toMatch(/^sketch\.ino:3:1: error/);
    expect(reported).toMatch(/\.\.\. \d+ more characters of compiler output omitted\.$/);
  });

  it("finds the marker at every chunk boundary and keeps exactly the output before it", () => {
    const prefix = `${"warning: unused variable\n".repeat(4)}[[IO_REGISTRY_START]]`;
    const text = `${prefix}[[RUNTIME_START]]\nrun\n`;
    for (let size = 1; size <= 48; size += 1) {
      const harness = createCompileHarness();
      for (let offset = 0; offset < text.length; offset += size) harness.stdout(text.slice(offset, offset + size));

      expect(harness.onRuntimeStart, `chunk size ${size}`).toHaveBeenCalledOnce();
      expect(harness.state.compileErrorBuffer.value, `chunk size ${size}`).toBe(prefix);
      expect(harness.parsedLines, `chunk size ${size}`).toEqual(["run"]);
    }
  });

  it("never accepts an embedded marker once its context has left the scan carry", () => {
    const text = `${"x".repeat(100)}[[RUNTIME_START]]${"y".repeat(100)}`;
    for (const size of [1, 7, 17, 64]) {
      const harness = createCompileHarness();
      for (let offset = 0; offset < text.length; offset += size) harness.stdout(text.slice(offset, offset + size));

      expect(harness.state.isCompilePhase.value, `chunk size ${size}`).toBe(true);
      expect(harness.state.compileErrorBuffer.value, `chunk size ${size}`).toBe(text);
    }
  });
});
