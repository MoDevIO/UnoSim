import { useCallback, useEffect, useRef, useState } from "react";
import type { CodeActivityTarget, CodeActivityTargetInfo } from "@shared/code-activity";
import { sameCodeActivityTarget } from "@/lib/code-activity-target";
import { fetchCodeActivityDiagram, type CodeActivityResult } from "@/lib/code-activity-api";
import type { TutorSketch } from "@/hooks/use-tutor";

export type CodeActivityState =
  | { readonly phase: "idle" }
  | { readonly phase: "loading"; readonly target: CodeActivityTarget; readonly targets: readonly CodeActivityTargetInfo[] }
  | { readonly phase: "done"; readonly target: CodeActivityTarget; readonly result: CodeActivityResult; readonly targets: readonly CodeActivityTargetInfo[] };

const SKETCH_TARGET: CodeActivityTarget = { kind: "sketch" };
const NO_TARGETS: readonly CodeActivityTargetInfo[] = [];

/**
 * The activity diagram of the project's code. Every `draw` reads the project as it is at that moment (so
 * "Redraw" shows the current editor content) and the Tutor language when the request is sent; it cancels
 * the request before it, whose late answer is ignored.
 */
export function useCodeActivityDiagram(sketch: TutorSketch): {
  readonly state: CodeActivityState;
  readonly draw: (target?: CodeActivityTarget) => void;
  readonly cancel: () => void;
} {
  const [state, setState] = useState<CodeActivityState>({ phase: "idle" });
  const sketchRef = useRef(sketch);
  sketchRef.current = sketch;
  const targetRef = useRef<CodeActivityTarget>(SKETCH_TARGET);
  const targetsRef = useRef<readonly CodeActivityTargetInfo[]>(NO_TARGETS);
  const controllerRef = useRef<AbortController | null>(null);
  const counterRef = useRef(0);

  const cancel = useCallback(() => {
    counterRef.current += 1;
    controllerRef.current?.abort();
    controllerRef.current = null;
    setState((current) => (current.phase === "loading" ? { phase: "idle" } : current));
  }, []);

  const draw = useCallback((target?: CodeActivityTarget) => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    const request = ++counterRef.current;
    const chosen = target ?? targetRef.current;
    targetRef.current = chosen;
    setState({ phase: "loading", target: chosen, targets: targetsRef.current });
    void fetchCodeActivityDiagram(sketchRef.current, chosen, controller.signal).then((result) => {
      if (result === null || request !== counterRef.current) return;
      if (result.kind !== "error") {
        targetsRef.current = result.targets;
        // The function is gone (or the code cannot be read): the next draw shows the sketch, which is always there.
        if (!result.targets.some((info) => sameCodeActivityTarget(info.target, chosen))) targetRef.current = SKETCH_TARGET;
      }
      setState({ phase: "done", target: chosen, result, targets: targetsRef.current });
    });
  }, []);

  useEffect(() => () => {
    counterRef.current += 1;
    controllerRef.current?.abort();
  }, []);

  return { state, draw, cancel };
}
