import { useCallback, useLayoutEffect, useRef } from "react";

/**
 * A function with a stable identity that always runs the latest `fn` (React 18 stand-in for
 * `useEffectEvent`). For effects that run on some changes only but read current values when they do:
 * listed as a dependency it never re-runs the effect, and it never sees a stale render.
 * Call it from effects and event handlers, not during render.
 */
export function useEventCallback<Args extends unknown[], Result>(fn: (...args: Args) => Result): (...args: Args) => Result {
  const latest = useRef(fn);
  useLayoutEffect(() => {
    latest.current = fn;
  });
  return useCallback((...args: Args) => latest.current(...args), []);
}
