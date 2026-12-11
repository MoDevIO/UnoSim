import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useExternalApi, sendMessageToParent, sendEventToParent, emitPinStateChange, emitSimulationStateEvent, emitOperationErrorEvent } from "../../../client/src/hooks/use-external-api";
import { SimulatorActionType, SimulatorEventType, API_VERSION, type ServerStatusEventData } from "../../../client/src/types/external-api";

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ALLOWED_ORIGIN = "https://example.com";

/** Simulate an inbound postMessage with a given origin. */
function dispatchMessage(data: unknown, origin = ALLOWED_ORIGIN) {
  const event = new MessageEvent("message", { data, origin });
  globalThis.dispatchEvent(event);
}

/** Build default mock params for the hook. */
const buildParams = () => ({
  allowedOrigin: ALLOWED_ORIGIN,
  onLoadCode: vi.fn<(arg0: string) => void>(),
  onStartSimulation: vi.fn<() => void>(),
  onStopSimulation: vi.fn<() => void>(),
  onPauseSimulation: vi.fn<() => void>(),
  onResumeSimulation: vi.fn<() => void>(),
  onSetPinState: vi.fn<(arg0: number, arg1: number) => void>(),
  getPinState: vi.fn<(arg0: number) => number>(() => 1),
  onSerialInput: vi.fn<(arg0: string) => void>(),
  onSetSimulationTimeout: vi.fn<(arg0: number) => void>(),
  onSetOutputTab: vi.fn<(arg0: "compiler" | "messages" | "registry" | "debug") => void>(),
  getSimulationState: vi.fn<() => string>(() => "IDLE"),
  getServerStatus: vi.fn<() => ServerStatusEventData | null>(() => null),
});

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("useExternalApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("when embedded, ignores messages that do not come from the embedding window itself", () => {
    const parentWindow = { postMessage: vi.fn() } as unknown as Window;
    vi.spyOn(globalThis, "parent", "get").mockReturnValue(parentWindow);
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      globalThis.dispatchEvent(new MessageEvent("message", { data: { type: SimulatorActionType.LOAD_CODE, payload: { code: "x" } }, origin: ALLOWED_ORIGIN }));
    });
    expect(params.onLoadCode).not.toHaveBeenCalled();

    act(() => {
      globalThis.dispatchEvent(new MessageEvent("message", {
        data: { type: SimulatorActionType.LOAD_CODE, payload: { code: "from parent" } },
        origin: ALLOWED_ORIGIN,
        source: parentWindow as unknown as MessageEventSource,
      }));
    });
    expect(params.onLoadCode).toHaveBeenCalledWith("from parent");
  });

  // ── Test 1: LOAD_CODE ────────────────────────────────────────────────────

  it("LOAD_CODE updates the editor content via onLoadCode callback", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.LOAD_CODE,
        payload: { code: "void setup() {}" },
      });
    });

    expect(params.onLoadCode).toHaveBeenCalledOnce();
    expect(params.onLoadCode).toHaveBeenCalledWith("void setup() {}");
  });

  // ── Test 2: START_SIMULATION ─────────────────────────────────────────────

  it("START_SIMULATION triggers the handleCompileAndStart function", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.START_SIMULATION, payload: undefined });
    });

    expect(params.onStartSimulation).toHaveBeenCalledOnce();
  });

  // ── Test 3: SET_PIN_STATE ────────────────────────────────────────────────

  it("SET_PIN_STATE changes the value of a pin via onSetPinState callback", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SET_PIN_STATE,
        payload: { pin: 7, value: 1 },
      });
    });

    expect(params.onSetPinState).toHaveBeenCalledOnce();
    expect(params.onSetPinState).toHaveBeenCalledWith(7, 1);
  });

  // ── Test 4: Security – foreign origin is ignored ─────────────────────────

  it("ignores messages from a different origin (security check)", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage(
        { type: SimulatorActionType.START_SIMULATION, payload: undefined },
        "https://attacker.example.com",
      );
    });

    expect(params.onStartSimulation).not.toHaveBeenCalled();
  });

  // ── Test 5: STOP_SIMULATION ──────────────────────────────────────────────

  it("STOP_SIMULATION triggers the onStopSimulation callback", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.STOP_SIMULATION, payload: undefined });
    });

    expect(params.onStopSimulation).toHaveBeenCalledOnce();
  });

  // ── Test 6: GET_PIN_STATE ────────────────────────────────────────────────

  it("GET_PIN_STATE calls getPinState and posts a response", () => {
    const params = buildParams();
    const postMessageSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.GET_PIN_STATE,
        payload: { pin: 3 },
      });
    });

    expect(params.getPinState).toHaveBeenCalledWith(3);
    expect(postMessageSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "GET_PIN_STATE", success: true, data: 1 }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 7: Listener is removed on unmount ───────────────────────────────

  it("removes the message listener when the component unmounts", () => {
    const params = buildParams();
    const addSpy = vi.spyOn(globalThis, "addEventListener");
    const removeSpy = vi.spyOn(globalThis, "removeEventListener");

    const { unmount } = renderHook(() => useExternalApi(params));

    const added = addSpy.mock.calls.find(([event]) => event === "message");
    const handler = added?.[1];
    expect(handler).toBeDefined();

    unmount();

    const removed = removeSpy.mock.calls.find(
      ([event, fn]) => event === "message" && fn === handler,
    );
    expect(removed).toBeDefined();
  });

  // ── Test 8: Wildcard origin ("*") allows all origins ────────────────────

  it("accepts messages from any origin when allowedOrigin is '*'", () => {
    const params = { ...buildParams(), allowedOrigin: "*" };
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage(
        { type: SimulatorActionType.START_SIMULATION, payload: undefined },
        "https://any-origin.com",
      );
    });

    expect(params.onStartSimulation).toHaveBeenCalledOnce();
  });

  // ── Test 9: Malformed / non-object message is silently ignored ───────────

  it("silently ignores non-object messages without throwing", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    expect(() => {
      act(() => {
        dispatchMessage("not-an-object");
      });
    }).not.toThrow();

    expect(params.onLoadCode).not.toHaveBeenCalled();
    expect(params.onStartSimulation).not.toHaveBeenCalled();
  });

  // ── Test 10: Unknown action type is silently ignored ─────────────────────

  it("silently ignores messages with an unknown action type", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: "UNKNOWN_ACTION", payload: {} });
    });

    expect(params.onLoadCode).not.toHaveBeenCalled();
    expect(params.onStartSimulation).not.toHaveBeenCalled();
    expect(params.onSetPinState).not.toHaveBeenCalled();
  });

  // ── Test 11: PAUSE_SIMULATION ────────────────────────────────────────────

  it("PAUSE_SIMULATION triggers the onPauseSimulation callback", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.PAUSE_SIMULATION, payload: undefined });
    });

    expect(params.onPauseSimulation).toHaveBeenCalledOnce();
  });

  // ── Test 12: RESUME_SIMULATION ───────────────────────────────────────────

  it("RESUME_SIMULATION triggers the onResumeSimulation callback", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.RESUME_SIMULATION, payload: undefined });
    });

    expect(params.onResumeSimulation).toHaveBeenCalledOnce();
  });

  // ── Test 13: SERIAL_INPUT ────────────────────────────────────────────────

  it("SERIAL_INPUT calls onSerialInput with string data", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SERIAL_INPUT,
        payload: { data: "Hello\n" },
      });
    });

    expect(params.onSerialInput).toHaveBeenCalledOnce();
    expect(params.onSerialInput).toHaveBeenCalledWith("Hello\n");
  });

  // ── Test 14: SERIAL_INPUT — invalid payload ──────────────────────────────

  it("SERIAL_INPUT rejects non-string data with error response", () => {
    const params = buildParams();
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SERIAL_INPUT,
        payload: { data: 123 },
      });
    });

    expect(params.onSerialInput).not.toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SERIAL_INPUT", success: false }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 15: SET_SIMULATION_TIMEOUT ──────────────────────────────────────

  it("SET_SIMULATION_TIMEOUT updates the timeout value", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SET_SIMULATION_TIMEOUT,
        payload: { timeout: 30000 },
      });
    });

    expect(params.onSetSimulationTimeout).toHaveBeenCalledOnce();
    // API accepts ms, internal state uses seconds → 30000ms = 30s
    expect(params.onSetSimulationTimeout).toHaveBeenCalledWith(30);
  });

  // ── Test 16: SET_SIMULATION_TIMEOUT — negative value rejected ────────────

  it("SET_SIMULATION_TIMEOUT rejects negative timeout", () => {
    const params = buildParams();
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SET_SIMULATION_TIMEOUT,
        payload: { timeout: -1 },
      });
    });

    expect(params.onSetSimulationTimeout).not.toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SET_SIMULATION_TIMEOUT", success: false }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 17: SET_OUTPUT_TAB ──────────────────────────────────────────────

  it("SET_OUTPUT_TAB switches to the specified tab", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SET_OUTPUT_TAB,
        payload: { tab: "debug" },
      });
    });

    expect(params.onSetOutputTab).toHaveBeenCalledOnce();
    expect(params.onSetOutputTab).toHaveBeenCalledWith("debug");
  });

  // ── Test 18: SET_OUTPUT_TAB — invalid tab name ───────────────────────────

  it("SET_OUTPUT_TAB rejects invalid tab names", () => {
    const params = buildParams();
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.SET_OUTPUT_TAB,
        payload: { tab: "nonexistent" },
      });
    });

    expect(params.onSetOutputTab).not.toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "SET_OUTPUT_TAB", success: false }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 19: GET_SIMULATION_STATE ────────────────────────────────────────

  it("GET_SIMULATION_STATE returns the current simulation state", () => {
    const params = buildParams();
    params.getSimulationState.mockReturnValue("running");
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.GET_SIMULATION_STATE, payload: undefined });
    });

    expect(params.getSimulationState).toHaveBeenCalledOnce();
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "GET_SIMULATION_STATE", success: true, data: "running" }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 20: LOAD_CODE — invalid payload sends error response ────────────

  it("LOAD_CODE rejects non-string code with error response", () => {
    const params = buildParams();
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.LOAD_CODE,
        payload: { code: 42 },
      });
    });

    expect(params.onLoadCode).not.toHaveBeenCalled();
    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "LOAD_CODE", success: false }),
      ALLOWED_ORIGIN,
    );
  });

  // ── Test 21: All actions send responses ──────────────────────────────────

  it("START_SIMULATION sends a success response", () => {
    const params = buildParams();
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({ type: SimulatorActionType.START_SIMULATION, payload: undefined });
    });

    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({ type: "START_SIMULATION", success: true, version: API_VERSION }),
      ALLOWED_ORIGIN,
    );
  });
});

// ─── sendMessageToParent ──────────────────────────────────────────────────────

describe("sendMessageToParent", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("calls window.postMessage with the correct target origin", () => {
    const spy = vi.spyOn(globalThis, "postMessage");
    const response = { type: "serial_output", success: true, data: "hello\n" };

    sendMessageToParent(response, ALLOWED_ORIGIN);

    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ ...response, version: API_VERSION }),
      ALLOWED_ORIGIN,
    );
  });

  it("uses the provided target origin", () => {
    const spy = vi.spyOn(globalThis, "postMessage");
    const response = { type: "ping", success: true };

    sendMessageToParent(response, "*");

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ ...response, version: API_VERSION }),
      "*",
    );
  });
});

// ─── API Versioning Tests ────────────────────────────────────────────────────

describe("API Versioning", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sendMessageToParent includes API_VERSION in response", () => {
    const spy = vi.spyOn(globalThis, "postMessage");
    const response = { type: "test_response", success: true };

    sendMessageToParent(response, ALLOWED_ORIGIN);

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({ version: API_VERSION }),
      ALLOWED_ORIGIN,
    );
  });

  it("GET_PIN_STATE response includes version", () => {
    const params = { ...buildParams() };
    const postSpy = vi.spyOn(globalThis, "postMessage");
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.GET_PIN_STATE,
        payload: { pin: 5 },
      });
    });

    expect(postSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorActionType.GET_PIN_STATE,
      }),
      ALLOWED_ORIGIN,
    );
  });
});

// ─── Batch-Operations Tests ──────────────────────────────────────────────────

describe("BATCH_SET_PIN_STATE", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("processes BATCH_SET_PIN_STATE with multiple pins", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    act(() => {
      dispatchMessage({
        type: SimulatorActionType.BATCH_SET_PIN_STATE,
        payload: {
          pins: [
            { pin: 7, value: 1 },
            { pin: 8, value: 0 },
            { pin: 9, value: 1 },
          ],
        },
      });
    });

    // Verify all three pins were set
    expect(params.onSetPinState).toHaveBeenCalledTimes(3);
    expect(params.onSetPinState).toHaveBeenNthCalledWith(1, 7, 1);
    expect(params.onSetPinState).toHaveBeenNthCalledWith(2, 8, 0);
    expect(params.onSetPinState).toHaveBeenNthCalledWith(3, 9, 1);
  });

  it("silently handles empty pins array in BATCH_SET_PIN_STATE", () => {
    const params = buildParams();
    renderHook(() => useExternalApi(params));

    expect(() => {
      act(() => {
        dispatchMessage({
          type: SimulatorActionType.BATCH_SET_PIN_STATE,
          payload: { pins: [] },
        });
      });
    }).not.toThrow();

    expect(params.onSetPinState).not.toHaveBeenCalled();
  });
});

// ─── Event-Push System Tests ─────────────────────────────────────────────────

describe("Event-Push System (sendEventToParent)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("sendEventToParent sends PIN_STATE_CHANGE_EVENT with version", () => {
    const spy = vi.spyOn(globalThis, "postMessage");

    sendEventToParent(
      {
        version: API_VERSION,
        type: SimulatorEventType.PIN_STATE_CHANGE_EVENT,
        success: true,
        data: { pin: 13, value: 1 },
      },
      ALLOWED_ORIGIN,
    );

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorEventType.PIN_STATE_CHANGE_EVENT,
        data: { pin: 13, value: 1 },
      }),
      ALLOWED_ORIGIN,
    );
  });

  it("sendEventToParent sends SIMULATION_STATE_EVENT", () => {
    const spy = vi.spyOn(globalThis, "postMessage");

    sendEventToParent(
      {
        version: API_VERSION,
        type: SimulatorEventType.SIMULATION_STATE_EVENT,
        success: true,
        data: { state: "RUNNING", message: "Simulation started" },
      },
      ALLOWED_ORIGIN,
    );

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorEventType.SIMULATION_STATE_EVENT,
        data: expect.objectContaining({ state: "RUNNING" }),
      }),
      ALLOWED_ORIGIN,
    );
  });

  it("event message includes version for compatibility tracking", () => {
    const spy = vi.spyOn(globalThis, "postMessage");

    sendEventToParent(
      {
        version: API_VERSION,
        type: SimulatorEventType.PIN_STATE_CHANGE_EVENT,
        success: true,
        data: { pin: 7, value: 0 },
      },
      "*",
    );

    const callArgs = spy.mock.calls[0];
    expect(callArgs[0]).toHaveProperty("version");
    expect(callArgs[0].version).toBe(API_VERSION);
  });
});

// ─── emitPinStateChange ──────────────────────────────────────────────────────

describe("emitPinStateChange", () => {
  afterEach(vi.restoreAllMocks);

  it("posts a PIN_STATE_CHANGE_EVENT with correct pin and value", () => {
    const spy = vi.spyOn(window.parent, "postMessage");

    emitPinStateChange(13, 1);

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorEventType.PIN_STATE_CHANGE_EVENT,
        success: true,
        data: { pin: 13, value: 1 },
      }),
      expect.any(String),
    );
  });

  it("silently ignores postMessage errors", () => {
    vi.spyOn(window.parent, "postMessage").mockImplementation(() => {
      throw new Error("cross-origin blocked");
    });

    expect(() => emitPinStateChange(7, 0)).not.toThrow();
  });
});

// ─── emitSimulationStateEvent ────────────────────────────────────────────────

describe("emitSimulationStateEvent", () => {
  afterEach(vi.restoreAllMocks);

  it("posts a SIMULATION_STATE_EVENT with the given state", () => {
    const spy = vi.spyOn(window.parent, "postMessage");

    emitSimulationStateEvent("RUNNING");

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorEventType.SIMULATION_STATE_EVENT,
        success: true,
        data: expect.objectContaining({ state: "RUNNING" }),
      }),
      expect.any(String),
    );
  });

  it("includes optional message when provided", () => {
    const spy = vi.spyOn(window.parent, "postMessage");

    emitSimulationStateEvent("ERROR", "Sketch crashed");

    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ state: "ERROR", message: "Sketch crashed" }),
      }),
      expect.any(String),
    );
  });

  it("silently ignores postMessage errors", () => {
    vi.spyOn(window.parent, "postMessage").mockImplementation(() => {
      throw new Error("cross-origin blocked");
    });

    expect(() => emitSimulationStateEvent("IDLE")).not.toThrow();
  });
});

// ─── emitOperationErrorEvent ────────────────────────────────────────────────

describe("emitOperationErrorEvent", () => {
  afterEach(vi.restoreAllMocks);

  it.each([
    ["RATE_LIMITED", "Too many requests", 9],
    ["SIMULATION_ALREADY_ACTIVE", "Already running", undefined],
    ["SYSTEM_BUSY", "Busy", 5],
    ["FUTURE_OPERATION_ERROR", "Future failure", undefined],
  ] as const)("posts %s with structured data", (code, message, retryAfter) => {
    const spy = vi.spyOn(window.parent, "postMessage");
    renderHook(() => useExternalApi(buildParams()));

    emitOperationErrorEvent({
      operation: "start_simulation",
      code,
      message,
      ...(retryAfter === undefined ? {} : { retryAfter }),
    });

    expect(spy).toHaveBeenCalledOnce();
    expect(spy).toHaveBeenCalledWith(
      expect.objectContaining({
        version: API_VERSION,
        type: SimulatorEventType.OPERATION_ERROR_EVENT,
        success: false,
        data: {
          operation: "start_simulation",
          code,
          message,
          ...(retryAfter === undefined ? {} : { retryAfter }),
        },
      }),
      ALLOWED_ORIGIN,
    );
  });

  it("does not throw when the parent rejects the event", () => {
    renderHook(() => useExternalApi(buildParams()));
    vi.spyOn(window.parent, "postMessage").mockImplementation(() => {
      throw new Error("cross-origin blocked");
    });

    expect(() => emitOperationErrorEvent({
      operation: "compile",
      code: "RATE_LIMITED",
      message: "Too many requests",
    })).not.toThrow();
  });

  // ── API 1.5.0: board and runtime ─────────────────────────────────────────

  describe("API 1.5.0 (plan P4.7)", () => {
    const boardInfo = (board: "uno" | "nano", runtime?: "browser" | "host-mock") => () => ({
      board,
      boardName: board === "nano" ? "Arduino Nano" : "Arduino UNO",
      ...(runtime ? { runtime } : {}),
    });
    const lastResponse = (spy: ReturnType<typeof vi.spyOn>) => spy.mock.calls.at(-1)?.[0] as Record<string, unknown>;

    it("reports version 1.5.0", () => {
      expect(API_VERSION).toBe("1.5.0");
    });

    it("GET_STATE answers with the board, the runtime and the simulation state", () => {
      const params = { ...buildParams(), getBoardInfo: boardInfo("nano", "browser") };
      const post = vi.spyOn(globalThis, "postMessage");
      renderHook(() => useExternalApi(params));

      act(() => dispatchMessage({ type: SimulatorActionType.GET_STATE, payload: undefined }));

      expect(lastResponse(post)).toMatchObject({
        version: "1.5.0",
        type: SimulatorActionType.GET_STATE,
        success: true,
        data: { board: "nano", boardName: "Arduino Nano", runtime: "browser", state: "IDLE" },
      });
    });

    it("GET_STATE without board information names the Uno and leaves the runtime out", () => {
      const post = vi.spyOn(globalThis, "postMessage");
      renderHook(() => useExternalApi(buildParams()));

      act(() => dispatchMessage({ type: SimulatorActionType.GET_STATE, payload: undefined }));

      expect(lastResponse(post)).toMatchObject({ success: true, data: { board: "uno", boardName: "Arduino UNO", state: "IDLE" } });
      expect((lastResponse(post).data as Record<string, unknown>).runtime).toBeUndefined();
    });

    it.each([
      ["uno", 19, true], ["uno", 20, false], ["nano", 21, true], ["nano", 22, false], ["uno", -1, false],
    ] as const)("SET_PIN_STATE on %s with pin %i is %s", (board, pin, accepted) => {
      const params = { ...buildParams(), getBoardInfo: boardInfo(board) };
      const post = vi.spyOn(globalThis, "postMessage");
      renderHook(() => useExternalApi(params));

      act(() => dispatchMessage({ type: SimulatorActionType.SET_PIN_STATE, payload: { pin, value: 1 } }));

      expect(params.onSetPinState).toHaveBeenCalledTimes(accepted ? 1 : 0);
      expect(lastResponse(post)).toMatchObject(accepted ? { success: true } : { success: false, error: `pin ${pin} does not exist on ${board === "nano" ? "Arduino Nano" : "Arduino UNO"}` });
    });

    it("GET_PIN_STATE refuses a pin the board does not have", () => {
      const params = { ...buildParams(), getBoardInfo: boardInfo("uno") };
      const post = vi.spyOn(globalThis, "postMessage");
      renderHook(() => useExternalApi(params));

      act(() => dispatchMessage({ type: SimulatorActionType.GET_PIN_STATE, payload: { pin: 20 } }));

      expect(lastResponse(post)).toMatchObject({ success: false, error: "pin 20 does not exist on Arduino UNO" });
      expect(params.getPinState).not.toHaveBeenCalled();
    });

    it("BATCH_SET_PIN_STATE is all or nothing: one missing pin rejects the batch", () => {
      const params = { ...buildParams(), getBoardInfo: boardInfo("uno") };
      const post = vi.spyOn(globalThis, "postMessage");
      renderHook(() => useExternalApi(params));

      act(() => dispatchMessage({ type: SimulatorActionType.BATCH_SET_PIN_STATE, payload: { pins: [{ pin: 7, value: 1 }, { pin: 21, value: 1 }, { pin: 30, value: 0 }] } }));

      expect(params.onSetPinState).not.toHaveBeenCalled();
      expect(lastResponse(post)).toMatchObject({ success: false, error: "pin 21 does not exist on Arduino UNO; pin 30 does not exist on Arduino UNO" });

      act(() => dispatchMessage({ type: SimulatorActionType.BATCH_SET_PIN_STATE, payload: { pins: [{ pin: 7, value: 1 }, { pin: 13, value: 0 }] } }));

      expect(params.onSetPinState.mock.calls).toEqual([[7, 1], [13, 0]]);
      expect(lastResponse(post)).toMatchObject({ success: true });
    });

    it("does not check pins without board information, as before", () => {
      const params = buildParams();
      renderHook(() => useExternalApi(params));

      act(() => dispatchMessage({ type: SimulatorActionType.SET_PIN_STATE, payload: { pin: 40, value: 1 } }));

      expect(params.onSetPinState).toHaveBeenCalledWith(40, 1);
    });
  });
});
