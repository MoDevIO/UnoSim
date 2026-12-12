/**
 * Tests for use-websocket-handler.ts
 *
 * Covers: message processing (serial_output, simulation_status, pin_state,
 * pin_state_batch, io_registry, compilation_status, compilation_error,
 * sim_telemetry), and the pure helper functions mergeParserWarnings /
 * extractPinKeyFromMessage.
 */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";

// Capture the messageQueue so we can pre-seed messages before render
let mockMessageQueue: any[] = [];
const consumeMessagesFn = vi.fn(() => {
  const msgs = [...mockMessageQueue];
  mockMessageQueue.length = 0;
  return msgs;
});

let mockIsConnected = true;

vi.mock("@/hooks/use-websocket", () => ({
  useWebSocket: () => ({
    isConnected: mockIsConnected,
    messageQueue: mockMessageQueue,
    consumeMessages: consumeMessagesFn,
    sendMessage: vi.fn(),
  }),
}));

vi.mock("@/lib/websocket-manager", () => ({
  getWebSocketManager: () => ({
    on: vi.fn(() => vi.fn()),
  }),
}));

vi.mock("@shared/logger", () => ({
  Logger: class {
    info() { /* no-op */ }
    debug() { /* no-op */ }
    warn() { /* no-op */ }
    error() { /* no-op */ }
  },
}));

vi.mock("@/lib/compilation-error-state", () => ({
  buildGccCompilationErrorState: vi.fn(() => ({
    cliOutput: "error output",
    hasCompilationErrors: true,
    lastCompilationResult: "error" as const,
    showCompilationOutput: true,
    parserPanelDismissed: false,
    activeOutputTab: "compiler" as const,
  })),
}));

vi.mock("@/hooks/use-telemetry-store", () => ({
  telemetryStore: { pushTelemetry: vi.fn() },
}));

vi.mock("@/hooks/use-external-api", () => ({
  emitPinStateChange: vi.fn(),
  emitSimulationStateEvent: vi.fn(),
  emitOperationErrorEvent: vi.fn(),
}));

function createMockParams() {
  return {
    simulationStatus: "running" as const,
    addDebugMessage: vi.fn(),
    setRxActivity: vi.fn(),
    appendSerialOutput: vi.fn(),
    appendRenderedText: vi.fn(),
    setSerialOutput: vi.fn(),
    setArduinoCliStatus: vi.fn(),
    setCliOutput: vi.fn(),
    setHasCompilationErrors: vi.fn(),
    setLastCompilationResult: vi.fn(),
    setShowCompilationOutput: vi.fn(),
    setParserPanelDismissed: vi.fn(),
    setActiveOutputTab: vi.fn(),
    setCompilationStatus: vi.fn(),
    setDockerGccPhase: vi.fn(),
    run: {
      report: vi.fn<(status: string, fromBrowser: boolean) => "apply" | "stopAnswer" | "stale">(() => "apply"),
      acceptsEvent: vi.fn<(fromBrowser: boolean) => boolean>(() => true),
      end: vi.fn(),
      connectionLost: vi.fn(),
    },
    stopRendering: vi.fn(),
    pauseRendering: vi.fn(),
    resumeRendering: vi.fn(),
    serialEventQueueRef: { current: [] },
    setPinStates: vi.fn(),
    setAnalogPinsUsed: vi.fn(),
    resetPinUI: vi.fn(),
    enqueuePinEvent: vi.fn(),
    setIoRegistry: vi.fn(),
    setBaudRate: vi.fn(),
    setSerialBaudrate: vi.fn(),
    pinToNumber: vi.fn((pin: string) => {
      const n = Number.parseInt(pin, 10);
      return Number.isNaN(n) ? null : n;
    }),
    setParserMessages: vi.fn(),
    setWorkerIndex: vi.fn(),
    setWorkerTotal: vi.fn(),
    toast: vi.fn(),
  };
}

import { getRuntimeHub } from "@/lib/runtime/runtime-hub";
import { useWebSocketHandler } from "@/hooks/use-websocket-handler";
import { emitOperationErrorEvent, emitSimulationStateEvent } from "@/hooks/use-external-api";

describe("useWebSocketHandler", () => {
  let params: ReturnType<typeof createMockParams>;

  beforeEach(() => {
    vi.clearAllMocks();
    mockMessageQueue = [];
    mockIsConnected = true;
    params = createMockParams();
  });

  describe("connection loss", () => {
    it("lets a browser run continue when the socket drops (plan P3.5)", () => {
      const hub = getRuntimeHub();
      hub.setActive("browser");
      try {
        const { rerender } = renderHook(() => useWebSocketHandler(params));

        mockIsConnected = false;
        rerender();

        expect(params.run.connectionLost).not.toHaveBeenCalled();
        expect(params.appendRenderedText).not.toHaveBeenCalled();
        expect(params.resetPinUI).not.toHaveBeenCalled();
      } finally {
        hub.setActive(undefined);
      }
    });

    it("returns a running simulation to idle with cleared pins when the socket drops", () => {
      const { rerender } = renderHook(() => useWebSocketHandler(params));

      mockIsConnected = false;
      rerender();

      expect(params.run.connectionLost).toHaveBeenCalledOnce();
      expect(params.stopRendering).toHaveBeenCalled();
      expect(params.setPinStates).toHaveBeenCalledWith([]);
      expect(params.setAnalogPinsUsed).toHaveBeenCalledWith([]);
      expect(params.setIoRegistry).toHaveBeenCalledWith(null);
      expect(params.resetPinUI).toHaveBeenCalledWith({ keepDetected: true });
      expect(params.setCompilationStatus).toHaveBeenCalledWith("ready");
      expect(params.appendRenderedText).toHaveBeenCalledWith(expect.stringContaining("connection to the server was lost"));
      expect(emitSimulationStateEvent).toHaveBeenCalledWith("IDLE");
    });

    it("resets a paused simulation too, but only once per lost connection", () => {
      const pausedParams = { ...params, simulationStatus: "paused" as const };
      const { rerender } = renderHook(() => useWebSocketHandler(pausedParams));

      mockIsConnected = false;
      rerender();
      rerender();

      expect(pausedParams.run.connectionLost).toHaveBeenCalledTimes(1);
      expect(pausedParams.appendRenderedText).toHaveBeenCalledTimes(1);
    });

    it("leaves an idle workspace, including compiler state, untouched, but forgets the unanswered stops", () => {
      const idleParams = { ...params, simulationStatus: "idle" as const };
      const { rerender } = renderHook(() => useWebSocketHandler(idleParams));

      mockIsConnected = false;
      rerender();

      expect(idleParams.run.connectionLost).toHaveBeenCalledOnce();
      expect(idleParams.appendRenderedText).not.toHaveBeenCalled();
      expect(idleParams.setCompilationStatus).not.toHaveBeenCalled();
      expect(idleParams.resetPinUI).not.toHaveBeenCalled();
    });

    it("processes a new run normally after reconnecting", () => {
      const { rerender } = renderHook(() => useWebSocketHandler(params));
      mockIsConnected = false;
      rerender();
      vi.clearAllMocks();

      mockIsConnected = true;
      mockMessageQueue = [{ type: "simulation_status", status: "running" }];
      rerender();

      expect(params.run.report).toHaveBeenCalledWith("running", false);
      expect(params.run.end).not.toHaveBeenCalled();
      expect(params.toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Simulation Started" }));
    });
  });

  it("logs the run events of a browser run as BROWSER over the worker, and the server's messages as SERVER", () => {
    const hub = getRuntimeHub();
    hub.setActive("browser");
    try {
      const { rerender } = renderHook(() => useWebSocketHandler(params));

      mockMessageQueue = [
        { type: "serial_output", data: "hi\n", isComplete: true },
        { type: "compilation_status", arduinoCliStatus: "success" },
      ];
      rerender();

      const logged = (params.addDebugMessage as ReturnType<typeof vi.fn>).mock.calls.map(([source, type, , protocol]) => [source, type, protocol]);
      expect(logged).toEqual([
        ["browser", "serial_output", "worker"],
        ["server", "compilation_status", "websocket"],
      ]);
    } finally {
      hub.setActive(undefined);
    }
  });

  it("returns sendMessage and isConnected", () => {
    const { result } = renderHook(() => useWebSocketHandler(params));
    expect(result.current.isConnected).toBe(true);
    expect(typeof result.current.sendMessage).toBe("function");
  });

  it("processes serial_output message", () => {
    mockMessageQueue.push({ type: "serial_output", data: "Hello\n", isComplete: true });

    renderHook(() => useWebSocketHandler(params));

    expect(params.appendSerialOutput).toHaveBeenCalled();
    expect(params.setRxActivity).toHaveBeenCalled();
  });

  it("skips timing control messages in serial output", () => {
    mockMessageQueue.push({
      type: "serial_output",
      data: "[[TIME_RESUMED:123]]",
      isComplete: true,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.appendSerialOutput).not.toHaveBeenCalled();
  });

  it("handles system messages (--- ... ---)", () => {
    mockMessageQueue.push({
      type: "serial_output",
      data: "--- Simulation Started ---",
      isComplete: true,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.appendRenderedText).toHaveBeenCalledWith("--- Simulation Started ---");
  });

  it("processes simulation_status stopped", () => {
    mockMessageQueue.push({ type: "simulation_status", status: "stopped" });

    renderHook(() => useWebSocketHandler(params));

    expect(params.run.report).toHaveBeenCalledWith("stopped", false);
    expect(params.stopRendering).toHaveBeenCalled();
    expect(params.setPinStates).toHaveBeenCalledWith([]);
    expect(params.setIoRegistry).toHaveBeenCalledWith(null);
    expect(params.setCompilationStatus).toHaveBeenCalledWith("ready");
  });

  it("processes simulation_status paused", () => {
    mockMessageQueue.push({ type: "simulation_status", status: "paused" });

    renderHook(() => useWebSocketHandler(params));

    expect(params.run.report).toHaveBeenCalledWith("paused", false);
    expect(params.pauseRendering).toHaveBeenCalled();
  });

  describe("after a host-mock stop (SSOT SimulationRuntime §3b)", () => {
    it("takes the server's answer to a stop without ending the run a second time", () => {
      params.run.report.mockReturnValue("stopAnswer");
      mockMessageQueue.push({ type: "simulation_status", status: "stopped" });

      renderHook(() => useWebSocketHandler(params));

      expect(params.run.report).toHaveBeenCalledWith("stopped", false);
      expect(params.stopRendering).not.toHaveBeenCalled();
      expect(params.setCompilationStatus).not.toHaveBeenCalled();
      expect(emitSimulationStateEvent).not.toHaveBeenCalled();
    });

    it("ignores a late status of the stopped run", () => {
      params.run.report.mockReturnValue("stale");
      mockMessageQueue.push({ type: "simulation_status", status: "running" });

      renderHook(() => useWebSocketHandler(params));

      expect(params.resumeRendering).not.toHaveBeenCalled();
      expect(params.toast).not.toHaveBeenCalled();
    });

    it("drops output, pins, the I/O registry and telemetry of the stopped run", () => {
      params.run.acceptsEvent.mockReturnValue(false);
      mockMessageQueue.push(
        { type: "serial_output", data: "late\n", isComplete: true },
        { type: "pin_state", pin: 13, stateType: "value", value: 1 },
        { type: "pin_state_batch", states: [{ pin: 13, stateType: "value", value: 0 }] },
        { type: "io_registry", registry: [], baudrate: 9600 },
      );

      renderHook(() => useWebSocketHandler(params));

      expect(params.run.acceptsEvent).toHaveBeenCalledWith(false);
      expect(params.appendSerialOutput).not.toHaveBeenCalled();
      expect(params.enqueuePinEvent).not.toHaveBeenCalled();
      expect(params.setIoRegistry).not.toHaveBeenCalled();
    });

    it("still handles compile messages and errors meanwhile", () => {
      params.run.acceptsEvent.mockReturnValue(false);
      mockMessageQueue.push({ type: "compilation_status", arduinoCliStatus: "compiling" });

      renderHook(() => useWebSocketHandler(params));

      expect(params.setArduinoCliStatus).toHaveBeenCalledWith("compiling");
    });

    it("tells the controller that a browser run's events come from the browser", () => {
      const hub = getRuntimeHub();
      hub.setActive("browser");
      try {
        mockMessageQueue.push({ type: "simulation_status", status: "running" }, { type: "serial_output", data: "x", isComplete: false });

        renderHook(() => useWebSocketHandler(params));

        expect(params.run.report).toHaveBeenCalledWith("running", true);
        expect(params.run.acceptsEvent).toHaveBeenCalledWith(true);
      } finally {
        hub.setActive(undefined);
      }
    });
  });

  it("processes simulation_status running", () => {
    mockMessageQueue.push({ type: "simulation_status", status: "running" });

    renderHook(() => useWebSocketHandler(params));

    expect(params.run.report).toHaveBeenCalledWith("running", false);
    expect(params.resumeRendering).toHaveBeenCalled();
    expect(params.toast).toHaveBeenCalledWith({
      title: "Simulation Started",
      description: "Arduino simulation is now running",
    });
  });

  it("shows the rate limit toast for a rejected simulation start", () => {
    const message = "Rate limit reached: each user may have at most 5 running or waiting simulations.";
    mockMessageQueue.push({
      type: "operation_error",
      operation: "start_simulation",
      code: "RATE_LIMITED",
      message,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.toast).toHaveBeenCalledWith({
      title: "Rate limit",
      description: message,
      variant: "destructive",
    });
  });

  it("keeps the tab's running simulation when a second start is rejected", () => {
    const message = "A simulation is already running or waiting to start in this session. Stop it first.";
    mockMessageQueue.push({
      type: "operation_error",
      operation: "start_simulation",
      code: "SIMULATION_ALREADY_ACTIVE",
      message,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.run.end).not.toHaveBeenCalled();
    expect(params.toast).toHaveBeenCalledWith({
      title: "Simulation already running",
      description: message,
      variant: "destructive",
    });
    expect(emitOperationErrorEvent).toHaveBeenCalledOnce();
  });

  it("shows the required SYSTEM_BUSY message", () => {
    const message = "The simulator is busy right now. Please try again in a few seconds.";
    mockMessageQueue.push({
      type: "operation_error",
      operation: "start_simulation",
      code: "SYSTEM_BUSY",
      message,
      retryAfter: 5,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setCliOutput).toHaveBeenCalledWith(message);
    expect(params.setShowCompilationOutput).toHaveBeenCalledWith(true);
    expect(params.setActiveOutputTab).toHaveBeenCalledWith("compiler");
    expect(params.run.end).toHaveBeenCalledOnce();
    expect(emitOperationErrorEvent).toHaveBeenCalledOnce();
    expect(emitOperationErrorEvent).toHaveBeenCalledWith({
      operation: "start_simulation",
      code: "SYSTEM_BUSY",
      message,
      retryAfter: 5,
    });
  });

  it.each([
    ["RATE_LIMITED", "Too many requests", 9],
    ["SIMULATION_ALREADY_ACTIVE", "Already running", undefined],
    ["SYSTEM_BUSY", "Busy", 5],
    ["FUTURE_OPERATION_ERROR", "Future failure", undefined],
  ] as const)("forwards %s operation errors once", (code, message, retryAfter) => {
    mockMessageQueue.push({
      type: "operation_error",
      operation: "start_simulation",
      code,
      message,
      ...(retryAfter === undefined ? {} : { retryAfter }),
    });

    renderHook(() => useWebSocketHandler(params));

    expect(emitOperationErrorEvent).toHaveBeenCalledOnce();
    expect(emitOperationErrorEvent).toHaveBeenCalledWith({
      operation: "start_simulation",
      code,
      message,
      ...(retryAfter === undefined ? {} : { retryAfter }),
    });
  });

  it("does not emit a duplicate event when the hook rerenders", () => {
    mockMessageQueue.push({
      type: "operation_error",
      operation: "start_simulation",
      code: "SYSTEM_BUSY",
      message: "Busy",
    });

    const { rerender } = renderHook(() => useWebSocketHandler(params));
    rerender();

    expect(emitOperationErrorEvent).toHaveBeenCalledOnce();
  });

  it("processes pin_state message", () => {
    mockMessageQueue.push({ type: "pin_state", pin: 13, stateType: "digital", value: 1 });

    renderHook(() => useWebSocketHandler(params));

    expect(params.enqueuePinEvent).toHaveBeenCalledWith(13, "digital", 1);
  });

  it("emits pin state change on pin_state value/pwm events", () => {
    // 'value' type should trigger emitPinStateChange (External API bridge)
    mockMessageQueue.push({ type: "pin_state", pin: 5, stateType: "value", value: 255 });

    renderHook(() => useWebSocketHandler(params));

    expect(params.enqueuePinEvent).toHaveBeenCalledWith(5, "value", 255);
  });

  it("processes pin_state_batch message", () => {
    mockMessageQueue.push({
      type: "pin_state_batch",
      states: [
        { pin: 13, stateType: "digital", value: 1 },
        { pin: 12, stateType: "digital", value: 0 },
      ],
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.enqueuePinEvent).toHaveBeenCalledTimes(2);
  });

  it("emits pin state change in pin_state_batch for value/pwm states", () => {
    mockMessageQueue.push({
      type: "pin_state_batch",
      states: [
        { pin: 3, stateType: "pwm", value: 128 },
        { pin: 4, stateType: "value", value: 1 },
        { pin: 5, stateType: "digital", value: 0 }, // no emit for this one
      ],
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.enqueuePinEvent).toHaveBeenCalledTimes(3);
  });

  it("processes compilation_status message", () => {
    mockMessageQueue.push({
      type: "compilation_status",
      arduinoCliStatus: "compiling",
      message: "Compiling sketch...",
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setArduinoCliStatus).toHaveBeenCalledWith("compiling");
    expect(params.setCompilationStatus).toHaveBeenCalledWith("compiling");
    expect(params.setDockerGccPhase).toHaveBeenCalledWith("active");
    expect(params.setCliOutput).toHaveBeenCalledWith("Compiling sketch...");
  });

  it("ends visible compilation state on terminal WebSocket compile success", () => {
    mockMessageQueue.push({
      type: "compilation_status",
      arduinoCliStatus: "success",
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setArduinoCliStatus).toHaveBeenCalledWith("success");
    expect(params.setCompilationStatus).toHaveBeenCalledWith("success");
    expect(params.setDockerGccPhase).toHaveBeenCalledWith("idle");
  });

  it("ends visible compilation state on terminal WebSocket compile error", () => {
    mockMessageQueue.push({
      type: "compilation_status",
      arduinoCliStatus: "error",
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setArduinoCliStatus).toHaveBeenCalledWith("error");
    expect(params.setCompilationStatus).toHaveBeenCalledWith("error");
    expect(params.setDockerGccPhase).toHaveBeenCalledWith("idle");
  });

  it("does not let idle WebSocket compile status overwrite an active visible state", () => {
    mockMessageQueue.push({
      type: "compilation_status",
      arduinoCliStatus: "idle",
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setArduinoCliStatus).toHaveBeenCalledWith("idle");
    expect(params.setCompilationStatus).not.toHaveBeenCalled();
    expect(params.setDockerGccPhase).toHaveBeenCalledWith("idle");
  });

  it("keeps the visible spinner state active when simulation starts before sandbox compilation finishes", () => {
    mockMessageQueue.push(
      { type: "simulation_status", status: "running" },
      { type: "compilation_status", arduinoCliStatus: "compiling" },
    );

    renderHook(() => useWebSocketHandler(params));

    expect(params.run.report).toHaveBeenCalledWith("running", false);
    expect(params.setCompilationStatus).toHaveBeenCalledWith("compiling");
    expect(params.setDockerGccPhase).toHaveBeenCalledWith("active");
  });

  it("processes compilation_error message", () => {
    mockMessageQueue.push({
      type: "compilation_error",
      data: { errors: ["error1"] },
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setCompilationStatus).toHaveBeenCalledWith("error");
    expect(params.run.end).toHaveBeenCalledOnce();
    expect(params.setHasCompilationErrors).toHaveBeenCalledWith(true);
  });

  it("processes sim_telemetry message", async () => {
    const { telemetryStore } = await import("@/hooks/use-telemetry-store");
    mockMessageQueue.push({
      type: "sim_telemetry",
      metrics: { loopCount: 42 },
    });

    renderHook(() => useWebSocketHandler(params));

    expect(telemetryStore.pushTelemetry).toHaveBeenCalledWith({ loopCount: 42 });
  });

  it("processes io_registry with baudrate", () => {
    mockMessageQueue.push({
      type: "io_registry",
      registry: [
        { pin: "13", defined: true, usedAt: [{ line: 1, operation: "digitalWrite" }] },
      ],
      baudrate: 9600,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setIoRegistry).toHaveBeenCalled();
    expect(params.setBaudRate).toHaveBeenCalledWith(9600);
    expect(params.setSerialBaudrate).toHaveBeenCalledWith(9600);
  });

  it("detects analog pins from io_registry", () => {
    params.pinToNumber.mockImplementation((pin: string) => {
      if (pin === "A0") return 14;
      return Number.parseInt(pin, 10) || null;
    });

    mockMessageQueue.push({
      type: "io_registry",
      registry: [
        { pin: "A0", defined: true, usedAt: [{ line: 1, operation: "analogRead" }] },
      ],
      baudrate: 9600,
    });

    renderHook(() => useWebSocketHandler(params));

    expect(params.setAnalogPinsUsed).toHaveBeenCalled();
  });

  it("processes multiple messages in sequence", () => {
    mockMessageQueue.push(
      { type: "compilation_status", arduinoCliStatus: "compiling", message: "Start" },
      { type: "simulation_status", status: "running" },
      { type: "serial_output", data: "ready\n", isComplete: true },
    );

    renderHook(() => useWebSocketHandler(params));

    expect(params.setArduinoCliStatus).toHaveBeenCalledWith("compiling");
    expect(params.setCompilationStatus).toHaveBeenCalledWith("compiling");
    expect(params.run.report).toHaveBeenCalledWith("running", false);
    expect(params.appendSerialOutput).toHaveBeenCalled();
  });

  it("handles newline-only serial output", () => {
    mockMessageQueue.push({ type: "serial_output", data: "\n", isComplete: true });

    renderHook(() => useWebSocketHandler(params));

    // Should still trigger rx activity
    expect(params.setRxActivity).toHaveBeenCalled();
  });

  it("handles incomplete serial line (isComplete=false)", () => {
    mockMessageQueue.push({ type: "serial_output", data: "partial", isComplete: false });

    renderHook(() => useWebSocketHandler(params));

    expect(params.appendSerialOutput).toHaveBeenCalled();
    expect(params.setSerialOutput).toHaveBeenCalled();
  });
});
