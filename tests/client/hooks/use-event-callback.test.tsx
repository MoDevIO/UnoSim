import { renderHook } from "@testing-library/react";
import { useEffect } from "react";
import { describe, expect, it } from "vitest";
import { useEventCallback } from "../../../client/src/hooks/use-event-callback";

describe("useEventCallback", () => {
  it("keeps its identity across renders and runs the latest function", () => {
    const { result, rerender } = renderHook(({ value }) => useEventCallback((suffix: string) => `${value}${suffix}`), {
      initialProps: { value: "a" },
    });
    const first = result.current;

    rerender({ value: "b" });

    expect(result.current).toBe(first);
    expect(first("!")).toBe("b!");
  });

  it("lets an effect read the current value without running again when it changes", () => {
    const seen: number[] = [];
    let runs = 0;
    const { rerender } = renderHook(({ trigger, value }) => {
      const read = useEventCallback(() => value);
      useEffect(() => {
        runs++;
        seen.push(read());
      }, [trigger, read]);
    }, { initialProps: { trigger: 1, value: 10 } });

    rerender({ trigger: 1, value: 20 });
    expect(runs).toBe(1);

    rerender({ trigger: 2, value: 30 });
    expect(runs).toBe(2);
    expect(seen).toEqual([10, 30]);
  });
});
