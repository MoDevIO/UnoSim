import { describe, it, expect, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSimulationLifecycle } from "../../../client/src/hooks/use-simulation-lifecycle";

type Status = "idle" | "running" | "compiling" | "queued" | "paused";

function renderLifecycle(initial: { code?: string; status: Status; isStarting?: boolean; hasErr?: boolean }) {
  const stopRun = vi.fn();
  const resetPinUI = vi.fn();
  const hook = renderHook(
    ({ code, status, isStarting, hasErr }) =>
      useSimulationLifecycle({ code, simulationStatus: status, isStarting, stopRun, resetPinUI, hasCompilationErrors: hasErr }),
    { initialProps: { code: "a", isStarting: false, hasErr: false, ...initial } },
  );
  return { ...hook, stopRun, resetPinUI };
}

describe("useSimulationLifecycle", () => {
  it("stops simulation on code change when running", async () => {
    const { rerender, stopRun, resetPinUI } = renderLifecycle({ status: "running" });

    await act(async () => {
      rerender({ code: "b", status: "running", isStarting: false, hasErr: false });
    });

    expect(stopRun).toHaveBeenCalledOnce();
    // resetPinUI should be called at least once (preserve detected)
    expect(resetPinUI).toHaveBeenCalled();
  });

  it("stops a start that waits for the runtime's confirmation when the code changes", async () => {
    const { rerender, stopRun } = renderLifecycle({ status: "queued", isStarting: true });

    await act(async () => {
      rerender({ code: "b", status: "queued", isStarting: true, hasErr: false });
    });

    expect(stopRun).toHaveBeenCalledOnce();
  });

  it("keeps a start that still waits for the server connection: it compiles the new code", async () => {
    const { rerender, stopRun } = renderLifecycle({ status: "queued", isStarting: false });

    await act(async () => {
      rerender({ code: "b", status: "queued", isStarting: false, hasErr: false });
    });

    expect(stopRun).not.toHaveBeenCalled();
  });

  it("suppressAutoStopOnce prevents stopping on next edit", async () => {
    const { result, rerender, stopRun } = renderLifecycle({ status: "running" });

    act(() => {
      result.current.suppressAutoStopOnce();
    });

    await act(async () => {
      rerender({ code: "b", status: "running", isStarting: false, hasErr: false });
    });

    expect(stopRun).not.toHaveBeenCalled();
  });

  it("stops simulation when compilation errors appear", async () => {
    const { rerender, stopRun } = renderLifecycle({ code: "x", status: "running" });

    await act(async () => {
      rerender({ code: "x", status: "running", isStarting: false, hasErr: true });
    });

    expect(stopRun).toHaveBeenCalledOnce();
  });
});
