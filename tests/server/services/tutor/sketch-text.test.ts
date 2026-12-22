import { describe, expect, it } from "vitest";
import { composeTutorSketchText, splitTutorSketchText } from "../../../../server/services/tutor/sketch-text";

describe("Tutor sketch text", () => {
  const HEADERS = [{ name: "pins.h", content: "#pragma once\nconst int LED = 13;\n" }, { name: "lib/util.h", content: "int twice(int x) { return 2 * x; }" }];

  it("is the entry file alone without headers", () => {
    expect(composeTutorSketchText("void setup() {}", [])).toBe("void setup() {}");
    expect(splitTutorSketchText("void setup() {}")).toEqual({ code: "void setup() {}", headers: {} });
  });

  it("marks each header with its file name and splits back into the same files", () => {
    const text = composeTutorSketchText("void setup() {}\nvoid loop() {}\n", HEADERS);
    expect(text).toContain("\n\n// ---- Datei pins.h ----\n#pragma once");
    expect(splitTutorSketchText(text)).toEqual({
      code: "void setup() {}\nvoid loop() {}\n",
      headers: { "pins.h": HEADERS[0].content, "lib/util.h": HEADERS[1].content },
    });
  });
});
