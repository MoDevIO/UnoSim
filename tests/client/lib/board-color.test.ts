import { describe, expect, it } from "vitest";
import { DEFAULT_BOARD_COLOR, sanitizeBoardColor } from "@/lib/board-color";

describe("sanitizeBoardColor", () => {
  it.each(["#0f7391", "#FFFFFF", "#a1B2c3"])("keeps the hex colour %s", (color) => {
    expect(sanitizeBoardColor(color)).toBe(color);
  });

  it.each([null, undefined, "", "red", "#fff", "#12345g", "#1234567", "rgb(1,2,3)", "var(--color-brand-primary)"])(
    "falls back to the default for %s",
    (value) => {
      expect(sanitizeBoardColor(value)).toBe(DEFAULT_BOARD_COLOR);
    },
  );

  it("rejects a value that would break out of the SVG attribute", () => {
    expect(sanitizeBoardColor('#fff" onload="x')).toBe(DEFAULT_BOARD_COLOR);
    expect(sanitizeBoardColor('#000000"><script>alert(1)</script>')).toBe(DEFAULT_BOARD_COLOR);
  });
});
