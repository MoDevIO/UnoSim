import { useCallback } from "react";
import { holdsServerSimulation, type SimulationStatus } from "@shared/types/arduino.types";
import type { LibraryRequirement } from "@shared/library-requirements";
import type { RunControl } from "./use-simulation-controller";

interface WorkspaceResetOptions {
  readonly simulationStatus: SimulationStatus;
  readonly run: Pick<RunControl, "stop">;
  readonly invalidatePendingStart: () => void;
  readonly replaceLibraries: (libraries: readonly LibraryRequirement[]) => void;
  readonly clearOutputs: () => void;
  readonly resetPinUI: () => void;
  readonly resetStaticIoRegistry: () => void;
  readonly setRuntimeIoRegistry: (registry: null) => void;
  readonly setCompilationStatus: (status: "ready") => void;
  readonly setArduinoCliStatus: (status: "idle") => void;
  readonly setLastCompilationResult: (result: null) => void;
  readonly setHasCompiledOnce: (value: boolean) => void;
}

/**
 * A new workspace (all files replaced, or an example loaded) ends the run at once, cancels a start in
 * flight and forgets the build, its output and the runtime registry of the old source.
 */
export function useWorkspaceReset(options: WorkspaceResetOptions) {
  const {
    simulationStatus, run, invalidatePendingStart, replaceLibraries, clearOutputs, resetPinUI, resetStaticIoRegistry,
    setRuntimeIoRegistry, setCompilationStatus, setArduinoCliStatus, setLastCompilationResult, setHasCompiledOnce,
  } = options;

  const resetWorkspace = useCallback(() => {
    invalidatePendingStart();
    // The runtime only hears of it when it holds a run.
    run.stop({ send: holdsServerSimulation(simulationStatus) });
    clearOutputs();
    setRuntimeIoRegistry(null);
    setCompilationStatus("ready");
    setArduinoCliStatus("idle");
    setLastCompilationResult(null);
    setHasCompiledOnce(false);
  }, [invalidatePendingStart, run, simulationStatus, clearOutputs, setRuntimeIoRegistry, setCompilationStatus, setArduinoCliStatus, setLastCompilationResult, setHasCompiledOnce]);

  /** All files replaced: the sketch starts without libraries; an example sets its own right after (SSOT Libraries §8). */
  const onReplaceAllFiles = useCallback(() => {
    replaceLibraries([]);
    resetWorkspace();
    resetPinUI();
  }, [replaceLibraries, resetWorkspace, resetPinUI]);

  /** An example loaded: its static analysis starts from an empty registry. */
  const onLoadExample = useCallback(() => {
    resetWorkspace();
    resetStaticIoRegistry();
  }, [resetWorkspace, resetStaticIoRegistry]);

  return { onReplaceAllFiles, onLoadExample } as const;
}
