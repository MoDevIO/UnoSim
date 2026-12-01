import { useEffect, useRef, useCallback } from "react";

interface UseSimulationLifecycleOptions {
  code: string;
  /**
   * What counts as the source of the run: the content of every file of the project. An edit of any file
   * stops the run; opening another tab changes the shown `code` but not this. Without it, `code` itself.
   */
  sourceSignature?: string;
  /** True while a start was handed to a runtime and waits for its confirmation or a simulation slot. */
  isStarting?: boolean;
  simulationStatus: "idle" | "running" | "compiling" | "queued" | "paused";
  /** Stops the run at once (the controller tells the runtime). */
  stopRun: () => void;
  resetPinUI: (opts?: { keepDetected?: boolean }) => void;
  clearOutputs?: () => void;
  handlePause?: () => void;
  handleResume?: () => void;
  handleReset?: () => void;
  hasCompilationErrors?: boolean;
}

export function useSimulationLifecycle({
  code,
  sourceSignature,
  isStarting = false,
  simulationStatus,
  stopRun,
  resetPinUI,
  clearOutputs,
  handlePause,
  handleResume,
  handleReset,
  hasCompilationErrors = false,
}: UseSimulationLifecycleOptions) {
  // Temporary suppression flag (used when inserting editor suggestions)
  const skipAutoStopRef = useRef(false);

  // Remember last code to detect *edits* (not initial mount)
  const prevCodeRef = useRef<string | null>(null);

  const suppressAutoStopOnce = useCallback(() => {
    skipAutoStopRef.current = true;
  }, []);

  const stopSimulation = useCallback(() => {
    stopRun();
    resetPinUI();
  }, [stopRun, resetPinUI]);

  // Watch for source edits and stop a running, paused or (in the browser) starting simulation (unless suppressed)
  const watched = sourceSignature ?? code;
  useEffect(() => {
    const prev = prevCodeRef.current;
    if (prev === null) {
      prevCodeRef.current = watched;
      return;
    }

    if (prev === watched) return;

    prevCodeRef.current = watched;

    // A start handed to a runtime waits for its confirmation (or a slot): the confirmation must not start the old source.
    if ((simulationStatus === "running" || simulationStatus === "paused" || isStarting) && !skipAutoStopRef.current) {
      stopSimulation();
      // preserve detected pin modes when stopping due to edit
      try {
        resetPinUI({ keepDetected: true });
      } catch {}
    }

    skipAutoStopRef.current = false;
  }, [watched, simulationStatus, stopSimulation, resetPinUI, isStarting]);

  // Stop simulation automatically when compiler reports errors
  useEffect(() => {
    if (!hasCompilationErrors) return;
    if (simulationStatus === "running" || simulationStatus === "paused") {
      stopSimulation();
      // keep UI state consistent when compiler fails
      try {
        clearOutputs?.();
      } catch {}
    }
  }, [hasCompilationErrors, simulationStatus, stopSimulation, clearOutputs]);

  return {
    suppressAutoStopOnce,
    stopSimulation,
    pauseSimulation: handlePause ?? (() => {}),
    resumeSimulation: handleResume ?? (() => {}),
    resetSimulation: handleReset ?? (() => {}),
  } as const;
}
