import { useCallback, useRef, useState } from "react";
import { INITIAL_RUN_STATE, reduceRunState, type RunAction, type RunState } from "@/lib/runtime/run-state";

/**
 * The run state of the tab (SSOT SimulationRuntime §3b). `current()` reads it synchronously, so a message
 * handled right after a command already sees that command (React state would show it one render later).
 */
export function useRunState() {
  const latest = useRef<RunState>(INITIAL_RUN_STATE);
  const [state, setState] = useState<RunState>(INITIAL_RUN_STATE);
  const dispatch = useCallback((action: RunAction) => {
    const next = reduceRunState(latest.current, action);
    if (next === latest.current) return;
    latest.current = next;
    setState(next);
  }, []);
  const current = useCallback(() => latest.current, []);
  return { state, current, dispatch } as const;
}
