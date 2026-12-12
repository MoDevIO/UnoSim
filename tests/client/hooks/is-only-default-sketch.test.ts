import { describe, expect, it } from "vitest";
import { isOnlyDefaultSketch } from "@/hooks/use-file-system";

const start = { name: "sketch.ino", content: "void setup() {}\nvoid loop() {}\n" };

describe("isOnlyDefaultSketch", () => {
  it("holds for the untouched start sketch and for an empty editor", () => {
    expect(isOnlyDefaultSketch([{ name: "sketch.ino" }], start.content, start)).toBe(true);
    expect(isOnlyDefaultSketch([], "", null)).toBe(true);
  });

  it("fails once anything would be lost", () => {
    expect(isOnlyDefaultSketch([{ name: "sketch.ino" }], `${start.content}// edit\n`, start)).toBe(false);
    expect(isOnlyDefaultSketch([{ name: "blink.ino" }], start.content, start)).toBe(false);
    expect(isOnlyDefaultSketch([{ name: "sketch.ino" }, { name: "pins.h" }], start.content, start)).toBe(false);
    expect(isOnlyDefaultSketch([{ name: "sketch.ino" }], start.content, null)).toBe(false);
    expect(isOnlyDefaultSketch([], "void loop() {}", null)).toBe(false);
  });
});
