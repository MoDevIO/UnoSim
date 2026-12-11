import { describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider, onlineManager } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { buildSimulationImage } from "@unosim/avr-emulator/image";
import type { RuntimeKind } from "@shared/boards";
import { HOST_MOCK_ANSWER_MS, useSimulationController } from "../../../client/src/hooks/use-simulation-controller";

const createWrapper = () => {
  const queryClient = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
};

const buildParams = () => ({
  code: "",
  hasCompilationErrors: false,
  ensureBackendConnected: vi.fn(() => true),
  // The connection is open: every message goes out.
  sendMessage: vi.fn(() => true),
  sendMessageImmediate: vi.fn(() => false),
  resetPinUI: vi.fn(),
  clearOutputs: vi.fn(),
  serialEventQueueRef: { current: [] as Array<{ payload: never; receivedAt: number }> },
  pendingPinConflicts: [],
  uiFeedback: {
    logStopSimulation: vi.fn(),
    logPauseSimulation: vi.fn(),
    logResumeSimulation: vi.fn(),
    logStartSimulation: vi.fn(),
    logStartSimulationFallback: vi.fn(),
    showSimulationStartedToast: vi.fn(),
    showStartFailedToast: vi.fn(),
    showCodeModifiedToast: vi.fn(),
    showPauseFailedToast: vi.fn(),
    showResumeFailedToast: vi.fn(),
    showCommandNotConfirmedToast: vi.fn(),
    showCommandNotSentToast: vi.fn(),
    showPinConflictWarning: vi.fn(),
    extractErrorMessage: vi.fn(() => "error"),
  },
});

describe("useSimulationController", () => {
  it("sends compiled code and falls back to buffered WebSocket delivery", async () => {
    const params = buildParams();
    const { result } = renderHook(() => useSimulationController(params), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.setCompiledCode("compiled sketch");
      result.current.handleStart();
    });

    await waitFor(() => expect(result.current.simulationStatus).toBe("queued"));
    expect(params.sendMessageImmediate).toHaveBeenCalledWith({
      type: "start_simulation",
      timeout: 60,
      code: "compiled sketch",
    });
    expect(params.sendMessage).toHaveBeenCalledWith({
      type: "start_simulation",
      timeout: 60,
      code: "compiled sketch",
    });
    expect(params.uiFeedback.logStartSimulationFallback).toHaveBeenCalledOnce();
  });

  it("performs synchronous stop cleanup for reset callers", () => {
    const params = buildParams();
    const { result } = renderHook(() => useSimulationController(params), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.stopSimulationImmediately();
    });

    expect(params.sendMessage).toHaveBeenCalledWith({ type: "stop_simulation" });
    expect(params.serialEventQueueRef.current).toEqual([]);
    expect(params.resetPinUI).toHaveBeenCalledWith({ keepDetected: true });
    expect(result.current.simulationStatus).toBe("idle");
  });

  it("says so when a stop could not be sent because the connection is closed", () => {
    const params = buildParams();
    params.sendMessage = vi.fn(() => false);
    const { result } = renderHook(() => useSimulationController(params), {
      wrapper: createWrapper(),
    });

    act(() => {
      result.current.stopSimulationImmediately();
    });

    expect(params.uiFeedback.showCommandNotSentToast).toHaveBeenCalledWith("stop_simulation");
  });

  describe("host mock: only confirmed states (SSOT SimulationRuntime §3b)", () => {
    function hostMockSetup() {
      const runtimeHub = { load: vi.fn(), peek: vi.fn(), setActive: vi.fn(), active: "host-mock" as RuntimeKind | undefined };
      const params = { ...buildParams(), runtimeHub };
      const hook = renderHook(() => useSimulationController(params as never), { wrapper: createWrapper() });
      act(() => { hook.result.current.run.report("running", false); });
      return { params, hook };
    }

    it("keeps running after a pause the server does not confirm, and says so after 5 s", async () => {
      vi.useFakeTimers();
      try {
        const { params, hook } = hostMockSetup();
        act(() => hook.result.current.handlePause());
        await act(async () => vi.advanceTimersByTimeAsync(0)); // the mutation sends the pause
        expect(params.sendMessage).toHaveBeenCalledWith({ type: "pause_simulation" });
        await act(async () => vi.advanceTimersByTimeAsync(HOST_MOCK_ANSWER_MS - 1));
        expect(hook.result.current.simulationStatus).toBe("running");
        expect(params.uiFeedback.showCommandNotConfirmedToast).not.toHaveBeenCalled();

        await act(async () => vi.advanceTimersByTimeAsync(1));
        expect(params.uiFeedback.showCommandNotConfirmedToast).toHaveBeenCalledWith("pause");
        expect(hook.result.current.simulationStatus).toBe("running");
      } finally {
        vi.useRealTimers();
      }
    });

    it("shows nothing when the server confirms in time", async () => {
      vi.useFakeTimers();
      try {
        const { params, hook } = hostMockSetup();
        act(() => hook.result.current.handlePause());
        await act(async () => vi.advanceTimersByTimeAsync(100));
        act(() => { hook.result.current.run.report("paused", false); });
        act(() => hook.result.current.handleResume());
        await act(async () => vi.advanceTimersByTimeAsync(100));
        act(() => { hook.result.current.run.report("running", false); });
        await act(async () => vi.advanceTimersByTimeAsync(HOST_MOCK_ANSWER_MS * 2));
        expect(params.uiFeedback.showCommandNotConfirmedToast).not.toHaveBeenCalled();
        expect(hook.result.current.simulationStatus).toBe("running");
      } finally {
        vi.useRealTimers();
      }
    });

    it("drops the stopped run's events until the server answered the stop", () => {
      const { params, hook } = hostMockSetup();
      act(() => hook.result.current.stopSimulationImmediately());
      expect(params.sendMessage).toHaveBeenCalledWith({ type: "stop_simulation" });
      expect(hook.result.current.simulationStatus).toBe("idle");
      expect(hook.result.current.run.acceptsEvent(false)).toBe(false);

      let kind: string | undefined;
      act(() => { kind = hook.result.current.run.report("stopped", false); });
      expect(kind).toBe("stopAnswer");
      expect(hook.result.current.run.acceptsEvent(false)).toBe(true);
    });

    it("lets events through again when the server never answers the stop", async () => {
      vi.useFakeTimers();
      try {
        const { hook } = hostMockSetup();
        act(() => hook.result.current.stopSimulationImmediately());
        expect(hook.result.current.run.acceptsEvent(false)).toBe(false);
        await act(async () => vi.advanceTimersByTimeAsync(HOST_MOCK_ANSWER_MS));
        expect(hook.result.current.run.acceptsEvent(false)).toBe(true);
      } finally {
        vi.useRealTimers();
      }
    });

    it("does not wait for an answer when the stop did not go to the server", () => {
      const { hook } = hostMockSetup();
      act(() => hook.result.current.run.stop({ send: false }));
      expect(hook.result.current.simulationStatus).toBe("idle");
      expect(hook.result.current.run.acceptsEvent(false)).toBe(true);
    });
  });

  describe("browser emulation (plan P3.4)", () => {
    const hex = readFileSync(join(__dirname, "../../../packages/avr-emulator/tests/fixtures/uno-serial_probe.hex"), "utf8");
    const artifact = { ...buildSimulationImage({ board: "uno", hex }), buildId: "c".repeat(64) };

    function browserSetup(overrides: { hostMockUsable?: boolean } = {}) {
      const features = { serialInput: true, pause: true, resetWithoutCompile: true, survivesConnectionLoss: true };
      const runtime = { kind: "browser", features, start: vi.fn(), pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), reset: vi.fn() };
      let active: RuntimeKind | undefined;
      const runtimeHub = { load: vi.fn(async () => runtime), peek: vi.fn(() => runtime), setActive: vi.fn((kind) => { active = kind; }), get active() { return active; } };
      const params = { ...buildParams(), runtimeKind: "browser" as const, runtimeHub, ...overrides };
      const hook = renderHook(() => useSimulationController(params as never), { wrapper: createWrapper() });
      return { params, runtime, runtimeHub, hook };
    }

    it("starts the artifact in the browser runtime, without any server message and without the connection check", async () => {
      const { params, runtime, hook } = browserSetup();

      act(() => {
        hook.result.current.setCompiledArtifact(artifact);
        hook.result.current.handleStart();
      });

      // Pending until the worker confirms; the runtime reports the confirmation through the handler.
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));
      expect(runtime.start).toHaveBeenCalledWith({ kind: "browser", artifact, timeoutSec: 60 });
      expect(params.sendMessage).not.toHaveBeenCalled();
      expect(params.sendMessageImmediate).not.toHaveBeenCalled();
      expect(params.ensureBackendConnected).not.toHaveBeenCalled();
    });

    it("falls back to the host mock when the build has no image and the server offers it", async () => {
      const { params, runtime, runtimeHub, hook } = browserSetup({ hostMockUsable: true });

      act(() => {
        hook.result.current.setCompiledCode("compiled sketch");
        hook.result.current.setCompiledArtifact({ not: "an artifact" });
        hook.result.current.handleStart();
      });

      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));
      expect(runtime.start).not.toHaveBeenCalled();
      expect(runtimeHub.setActive).toHaveBeenLastCalledWith("host-mock");
      expect(params.sendMessageImmediate).toHaveBeenCalledWith(expect.objectContaining({ type: "start_simulation", code: "compiled sketch" }));
    });

    it("reports a start without an image when the host mock is not available either", async () => {
      const { params, runtime, hook } = browserSetup({ hostMockUsable: false });

      act(() => {
        hook.result.current.handleStart();
      });

      await waitFor(() => expect(params.uiFeedback.showStartFailedToast).toHaveBeenCalled());
      expect(runtime.start).not.toHaveBeenCalled();
      expect(hook.result.current.simulationStatus).toBe("idle");
    });

    it("pauses, resumes and stops a browser run in its runtime, without a message and without the connection check", async () => {
      const { params, runtime, hook } = browserSetup();
      act(() => {
        hook.result.current.setCompiledArtifact(artifact);
        hook.result.current.handleStart();
      });
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));
      act(() => hook.result.current.run.report("running", true)); // the worker's confirmation

      act(() => { hook.result.current.handlePause(); });
      await waitFor(() => expect(runtime.pause).toHaveBeenCalledOnce());
      expect(hook.result.current.simulationStatus).toBe("running"); // not confirmed yet
      act(() => hook.result.current.run.report("paused", true));
      act(() => { hook.result.current.handleResume(); });
      await waitFor(() => expect(runtime.resume).toHaveBeenCalledOnce());
      expect(hook.result.current.simulationStatus).toBe("paused");
      act(() => hook.result.current.run.report("running", true));
      act(() => { hook.result.current.handleStop(); });
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("idle"));

      expect(runtime.stop).toHaveBeenCalledOnce();
      expect(params.sendMessage).not.toHaveBeenCalled();
      expect(params.sendMessageImmediate).not.toHaveBeenCalled();
      expect(params.ensureBackendConnected).not.toHaveBeenCalled();
      // A browser stop is not answered by the server: nothing waits for it.
      expect(hook.result.current.run.acceptsEvent(false)).toBe(true);
    });

    it("still stops, pauses and resumes a browser run while the browser reports being offline", async () => {
      const { runtime, hook } = browserSetup();
      act(() => {
        hook.result.current.setCompiledArtifact(artifact);
        hook.result.current.handleStart();
      });
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));
      act(() => hook.result.current.run.report("running", true)); // the worker's confirmation

      onlineManager.setOnline(false);
      try {
        act(() => { hook.result.current.handlePause(); });
        await waitFor(() => expect(runtime.pause).toHaveBeenCalledOnce());
        act(() => hook.result.current.run.report("paused", true));
        act(() => { hook.result.current.handleResume(); });
        await waitFor(() => expect(runtime.resume).toHaveBeenCalledOnce());
        act(() => hook.result.current.run.report("running", true));
        act(() => { hook.result.current.handleStop(); });
        await waitFor(() => expect(hook.result.current.simulationStatus).toBe("idle"));
        expect(runtime.stop).toHaveBeenCalledOnce();
      } finally {
        onlineManager.setOnline(true);
      }
    });

    it("does not show a pause the worker has not confirmed: a pause before the run's confirmation leaves it pending", async () => {
      const { runtime, hook } = browserSetup();
      act(() => {
        hook.result.current.setCompiledArtifact(artifact);
        hook.result.current.handleStart();
      });
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));

      act(() => { hook.result.current.handlePause(); });
      await waitFor(() => expect(runtime.pause).toHaveBeenCalledOnce());

      expect(hook.result.current.simulationStatus).toBe("queued");
    });

    it("resets a running browser emulation without compiling again", async () => {
      const { params, runtime, hook } = browserSetup();
      expect(hook.result.current.resetWithoutCompile()).toBe(false); // nothing running
      act(() => {
        hook.result.current.setCompiledArtifact(artifact);
        hook.result.current.handleStart();
      });
      await waitFor(() => expect(hook.result.current.simulationStatus).toBe("queued"));
      act(() => hook.result.current.run.report("running", true)); // the worker's confirmation

      let done = false;
      act(() => { done = hook.result.current.resetWithoutCompile(); });

      expect(done).toBe(true);
      expect(runtime.reset).toHaveBeenCalledOnce();
      expect(params.clearOutputs).toHaveBeenCalled();
      expect(params.resetPinUI).toHaveBeenCalledWith({ keepDetected: true });
    });
  });
});

describe("useSimulationController board (plan P4.5)", () => {
  it("starts the image on the selected board", async () => {
    const hex = readFileSync(join(__dirname, "../../../packages/avr-emulator/tests/fixtures/uno-serial_probe.hex"), "utf8");
    const artifact = { ...buildSimulationImage({ board: "uno", hex }), buildId: "d".repeat(64) };
    const runtime = { start: vi.fn() };
    const runtimeHub = { load: vi.fn(async () => runtime), peek: vi.fn(() => runtime), active: undefined as RuntimeKind | undefined, setActive: vi.fn() };
    const params = { ...buildParams(), runtimeKind: "browser" as const, board: "nano" as const, runtimeHub };
    const { result } = renderHook(() => useSimulationController(params as never), { wrapper: createWrapper() });

    act(() => {
      result.current.setCompiledArtifact(artifact);
      result.current.handleStart();
    });

    await waitFor(() => expect(runtime.start).toHaveBeenCalled());
    expect(runtime.start).toHaveBeenCalledWith({ kind: "browser", artifact, board: "nano", timeoutSec: 60 });
  });
});
