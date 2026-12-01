import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { SimulationStatus } from "@shared/types/arduino.types";
import { useWorkspaceReset } from "../../../client/src/hooks/use-workspace-reset";

function setup(simulationStatus: SimulationStatus) {
  const calls: string[] = [];
  const track = (name: string) => vi.fn(() => { calls.push(name); });
  const options = {
    simulationStatus,
    run: { stop: vi.fn((opts: { send: boolean }) => { calls.push(`stop(send=${opts.send})`); }) },
    invalidatePendingStart: track("invalidatePendingStart"),
    replaceLibraries: vi.fn(() => { calls.push("replaceLibraries"); }),
    clearOutputs: track("clearOutputs"),
    resetPinUI: track("resetPinUI"),
    resetStaticIoRegistry: track("resetStaticIoRegistry"),
    setRuntimeIoRegistry: vi.fn(),
    setCompilationStatus: vi.fn(),
    setArduinoCliStatus: vi.fn(),
    setLastCompilationResult: vi.fn(),
    setHasCompiledOnce: vi.fn(),
  };
  const { result } = renderHook(() => useWorkspaceReset(options));
  return { options, calls, result };
}

describe("useWorkspaceReset", () => {
  it.each(["running", "paused", "queued"] as const)("stops a %s run and tells the runtime", (status) => {
    const { options, result } = setup(status);
    result.current.onReplaceAllFiles();
    expect(options.run.stop).toHaveBeenCalledWith({ send: true });
  });

  it("ends an idle workspace without a message to the runtime", () => {
    const { options, result } = setup("idle");
    result.current.onLoadExample();
    expect(options.run.stop).toHaveBeenCalledWith({ send: false });
  });

  it("forgets the build, its output and the runtime registry of the old source", () => {
    const { options, result } = setup("running");
    result.current.onLoadExample();
    expect(options.invalidatePendingStart).toHaveBeenCalledOnce();
    expect(options.clearOutputs).toHaveBeenCalledOnce();
    expect(options.setRuntimeIoRegistry).toHaveBeenCalledWith(null);
    expect(options.setCompilationStatus).toHaveBeenCalledWith("ready");
    expect(options.setArduinoCliStatus).toHaveBeenCalledWith("idle");
    expect(options.setLastCompilationResult).toHaveBeenCalledWith(null);
    expect(options.setHasCompiledOnce).toHaveBeenCalledWith(false);
  });

  it("replacing all files drops the libraries and resets the pins, but keeps the static registry for the new analysis", () => {
    const { calls, result } = setup("idle");
    result.current.onReplaceAllFiles();
    expect(calls).toEqual(["replaceLibraries", "invalidatePendingStart", "stop(send=false)", "clearOutputs", "resetPinUI"]);
  });

  it("loading an example keeps the libraries (the example sets its own) and starts from an empty registry", () => {
    const { options, calls, result } = setup("idle");
    result.current.onLoadExample();
    expect(options.replaceLibraries).not.toHaveBeenCalled();
    expect(options.resetPinUI).not.toHaveBeenCalled();
    expect(calls.at(-1)).toBe("resetStaticIoRegistry");
  });
});
