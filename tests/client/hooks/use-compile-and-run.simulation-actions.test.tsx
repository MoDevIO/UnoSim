import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { renderHook, act, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { useCompileAndRun } from "../../../client/src/hooks/use-compile-and-run";
import { apiRequest } from "../../../client/src/lib/query-client";
import type { IncomingArduinoMessage } from "../../../client/src/types/websocket";
import { getServerCapabilities } from "@/lib/server-capabilities";

vi.mock("@/lib/query-client", () => ({
  apiRequest: vi.fn(),
}));

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

// Start, Stop, Pause, Resume and Reset as the page uses them: through useCompileAndRun.
const buildParams = () => {
  return {
    editorRef: { current: { getValue: () => "void setup() {}\nvoid loop() {}" } },
    tabs: [{ id: "sketch", name: "sketch.ino", content: "void setup() {}\nvoid loop() {}" }],
    activeTabId: "sketch",
    code: "void setup() {}\nvoid loop() {}",
    setSerialOutput: vi.fn(),
    clearSerialOutput: vi.fn(),
    setParserMessages: vi.fn(),
    setParserPanelDismissed: vi.fn(),
    setIoRegistry: vi.fn(),
    setIsModified: vi.fn(),
    setDebugMessages: vi.fn(),
    isBackendUnreachableError: vi.fn(() => false),
    triggerErrorGlitch: vi.fn(),
    ensureBackendConnected: vi.fn(() => true),
    // The connection is open: every message goes out.
    sendMessage: vi.fn(() => true),
    resetPinUI: vi.fn(),
    addDebugMessage: vi.fn(),
    serialEventQueueRef: { current: [] as Array<{ payload: IncomingArduinoMessage; receivedAt: number }> },
    toast: vi.fn(),
    pendingPinConflicts: [] as number[],
    setPendingPinConflicts: vi.fn(),
    isModified: false,
  };
};

const recompiles = () => expect(apiRequest).toHaveBeenCalledWith("POST", "/api/compile", expect.anything());

describe("useCompileAndRun simulation actions", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("blocks all simulation actions offline even if the connection guard is stale", () => {
    const params = { ...buildParams(), capabilities: getServerCapabilities(false) };
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
      result.current.handleStop();
      result.current.handlePause();
      result.current.handleResume();
      result.current.handleReset();
    });

    expect(params.ensureBackendConnected).not.toHaveBeenCalled();
    expect(params.sendMessage).not.toHaveBeenCalled();
    expect(params.clearSerialOutput).not.toHaveBeenCalled();
    expect(apiRequest).not.toHaveBeenCalled();
  });

  it("returns initial state and assigns startSimulationRef", () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    expect(result.current.simulationStatus).toBe("idle");
    expect(result.current.hasCompiledOnce).toBe(false);
    expect(result.current.simulationTimeout).toBe(60);
    expect(typeof result.current.startSimulationRef.current).toBe("function");
  });

  it("handleStart starts simulation and sends message; running holds once the server confirms it", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "start_simulation" }),
      );
    });
    expect(result.current.simulationStatus).toBe("queued");
    expect(params.addDebugMessage).toHaveBeenCalled();

    act(() => { result.current.run.report("running", false); });
    expect(result.current.simulationStatus).toBe("running");
  });

  it("handleStop clears serial queue and stops simulation", async () => {
    const params = buildParams();
    params.serialEventQueueRef.current = [{ payload: { type: "serial_input", data: "x" }, receivedAt: 1 }];
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStop();
    });

    await waitFor(() => {
      expect(result.current.simulationStatus).toBe("idle");
    });

    expect(params.serialEventQueueRef.current).toEqual([]);
  });

  it("preserves the controller state sequence across start, pause, resume and reset", async () => {
    vi.useFakeTimers();
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    // Every state holds once the server confirmed it (SSOT SimulationRuntime §3b).
    act(() => result.current.handleStart());
    await waitFor(() => expect(result.current.simulationStatus).toBe("queued"));
    act(() => { result.current.run.report("running", false); });
    expect(result.current.simulationStatus).toBe("running");

    act(() => result.current.handlePause());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(result.current.simulationStatus).toBe("running");
    act(() => { result.current.run.report("paused", false); });
    expect(result.current.simulationStatus).toBe("paused");

    act(() => result.current.handleResume());
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(result.current.simulationStatus).toBe("paused");
    act(() => { result.current.run.report("running", false); });
    expect(result.current.simulationStatus).toBe("running");

    act(() => result.current.handleReset());
    // Reset stops a held run through the stop mutation, which runs after the current task.
    await act(async () => vi.advanceTimersByTimeAsync(0));
    expect(result.current.simulationStatus).toBe("idle");
    expect(params.clearSerialOutput).toHaveBeenCalled();
    await act(async () => vi.advanceTimersByTime(100));
    recompiles();
  });

  it("handleReset clears outputs and recompiles after delay", async () => {
    vi.useFakeTimers();
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("running", false);
    });

    act(() => {
      result.current.handleReset();
    });

    expect(params.clearSerialOutput).toHaveBeenCalled();
    expect(params.resetPinUI).toHaveBeenCalledWith({ keepDetected: true });

    await act(async () => {
      vi.advanceTimersByTime(120);
    });

    recompiles();
  });

  it("handlePause pauses simulation", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("running", false);
    });

    act(() => {
      result.current.handlePause();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "pause_simulation" }),
      );
    });
    expect(result.current.simulationStatus).toBe("running");
    act(() => { result.current.run.report("paused", false); });
    expect(result.current.simulationStatus).toBe("paused");
    expect(params.addDebugMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "pause_simulation" }),
    );
  });

  it("handleResume resumes simulation from paused", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("paused", false);
    });

    act(() => {
      result.current.handleResume();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "resume_simulation" }),
      );
    });
    expect(result.current.simulationStatus).toBe("paused");
    act(() => { result.current.run.report("running", false); });
    expect(result.current.simulationStatus).toBe("running");
    expect(params.addDebugMessage).toHaveBeenCalledWith(
      expect.objectContaining({ type: "resume_simulation" }),
    );
  });

  it("startMutation shows pin conflict warning when pendingPinConflicts exist", async () => {
    const params = buildParams();
    params.pendingPinConflicts = [2, 14, 15];
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(result.current.cliOutput).toContain("Pin usage conflict");
    });
    expect(result.current.cliOutput).toContain("2, A0, A1");
    expect(params.setPendingPinConflicts).toHaveBeenCalledWith([]);
  });

  it("waits for server confirmation before showing the success toast", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "start_simulation" }),
      );
    });
    expect(params.toast).not.toHaveBeenCalled();
  });

  it("startMutation error shows toast with error message", async () => {
    const params = buildParams();
    params.sendMessage = vi.fn(() => {
      throw new Error("Network error");
    });
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(params.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Start Failed",
          variant: "destructive",
        }),
      );
    });
  });

  it("startMutation error with isModified shows additional compile reminder", async () => {
    const params = buildParams();
    params.isModified = true;
    params.sendMessage = vi.fn(() => {
      throw new Error("Network error");
    });
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.setHasCompiledOnce(true);
    });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      const toastCalls = params.toast.mock.calls;
      const hasCompileReminder = toastCalls.some(
        (call) => call[0].title === "Code Modified",
      );
      expect(hasCompileReminder).toBe(true);
    });
  });

  it("pauseMutation error shows destructive toast", async () => {
    const params = buildParams();
    params.sendMessage = vi.fn(() => {
      throw new Error("Pause failed");
    });
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("running", false);
    });

    act(() => {
      result.current.handlePause();
    });

    await waitFor(() => {
      expect(params.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Pause failed",
          variant: "destructive",
        }),
      );
    });
  });

  it("resumeMutation error shows destructive toast", async () => {
    const params = buildParams();
    params.sendMessage = vi.fn(() => {
      throw new Error("Resume failed");
    });
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("paused", false);
    });

    act(() => {
      result.current.handleResume();
    });

    await waitFor(() => {
      expect(params.toast).toHaveBeenCalledWith(
        expect.objectContaining({
          title: "Resume failed",
          variant: "destructive",
        }),
      );
    });
  });

  it("handleStart exits early when ensureBackendConnected returns false", () => {
    const params = buildParams();
    params.ensureBackendConnected = vi.fn(() => false);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStart();
    });

    expect(params.ensureBackendConnected).toHaveBeenCalledWith("Start simulation");
    expect(params.sendMessage).not.toHaveBeenCalled();
  });

  it("handleStop exits early when ensureBackendConnected returns false", () => {
    const params = buildParams();
    params.ensureBackendConnected = vi.fn(() => false);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStop();
    });

    expect(params.ensureBackendConnected).toHaveBeenCalledWith("Stop simulation");
    expect(params.sendMessage).not.toHaveBeenCalled();
  });

  it("handlePause exits early when ensureBackendConnected returns false", () => {
    const params = buildParams();
    params.ensureBackendConnected = vi.fn(() => false);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handlePause();
    });

    expect(params.ensureBackendConnected).toHaveBeenCalledWith("Pause simulation");
    expect(params.sendMessage).not.toHaveBeenCalled();
  });

  it("handleResume exits early when ensureBackendConnected returns false", () => {
    const params = buildParams();
    params.ensureBackendConnected = vi.fn(() => false);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleResume();
    });

    expect(params.ensureBackendConnected).toHaveBeenCalledWith("Resume simulation");
    expect(params.sendMessage).not.toHaveBeenCalled();
  });

  it("handleReset exits early when ensureBackendConnected returns false", () => {
    const params = buildParams();
    params.ensureBackendConnected = vi.fn(() => false);
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleReset();
    });

    expect(params.ensureBackendConnected).toHaveBeenCalledWith("Reset simulation");
    expect(params.clearSerialOutput).not.toHaveBeenCalled();
  });

  it("startMutation uses simulationTimeout parameter", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.setSimulationTimeout(120);
    });

    act(() => {
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({
          type: "start_simulation",
          timeout: 120,
        }),
      );
    });
  });

  it("normalizes an obsolete unlimited timeout before sending it to the server", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.setSimulationTimeout(0);
      result.current.handleStart();
    });

    await waitFor(() => {
      expect(params.sendMessage).toHaveBeenCalledWith(
        expect.objectContaining({ type: "start_simulation", timeout: 60 }),
      );
    });
  });

  it("startSimulationRef can trigger start mutation directly", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    expect(result.current.startSimulationRef.current).not.toBeNull();

    act(() => {
      result.current.startSimulationRef.current?.();
    });

    await waitFor(() => {
      expect(result.current.simulationStatus).toBe("queued");
    });
  });

  it("stopMutation resets pin UI with keepDetected option", async () => {
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.handleStop();
    });

    await waitFor(() => {
      expect(params.resetPinUI).toHaveBeenCalledWith({ keepDetected: true });
    });
  });

  it("handleReset shows toast notification", async () => {
    vi.useFakeTimers();
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("running", false);
    });

    act(() => {
      result.current.handleReset();
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));

    expect(params.toast).toHaveBeenCalledWith(
      expect.objectContaining({
        title: "Resetting...",
        description: expect.stringContaining("Recompiling"),
      }),
    );

    vi.useRealTimers();
  });

  it("handleReset stops running simulation before reset", async () => {
    vi.useFakeTimers();
    const params = buildParams();
    const wrapper = createWrapper();
    const { result } = renderHook(() => useCompileAndRun(params), { wrapper });

    act(() => {
      result.current.run.report("running", false);
    });

    act(() => {
      result.current.handleReset();
    });
    await act(async () => vi.advanceTimersByTimeAsync(0));

    expect(params.sendMessage).toHaveBeenCalledWith({ type: "stop_simulation" });
    expect(result.current.simulationStatus).toBe("idle");

    vi.useRealTimers();
  });
});
