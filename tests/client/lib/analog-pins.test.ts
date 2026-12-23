import { describe, expect, it } from "vitest";
import { mergeAnalogPins } from "@/lib/analog-pins";

describe("mergeAnalogPins", () => {
  it("keeps the pins of the source while a run has reported none", () => {
    expect(mergeAnalogPins([14, 16], [])).toEqual([14, 16]);
  });

  it("adds the pins only the run has seen, sorted and without duplicates", () => {
    expect(mergeAnalogPins([16, 14], [15, 14])).toEqual([14, 15, 16]);
  });
});
