import { afterEach, describe, expect, it, vi } from "vitest";
import { emitPinStateChange } from "@/hooks/use-external-api";
import { detectParentOrigin } from "@/lib/parent-origin";

// A separate file: the module keeps the allowed origin once useExternalApi has run, and this
// test needs the state before any hook effect.
describe("external API events before useExternalApi has run", () => {
  afterEach(() => vi.restoreAllMocks());

  it("address the detected parent origin, never the wildcard", () => {
    const spy = vi.spyOn(globalThis.parent, "postMessage").mockImplementation(() => {});

    emitPinStateChange(13, 1);

    expect(spy).toHaveBeenCalledTimes(1);
    const targetOrigin = spy.mock.calls[0][1];
    expect(targetOrigin).not.toBe("*");
    expect(targetOrigin).toBe(detectParentOrigin());
  });
});
