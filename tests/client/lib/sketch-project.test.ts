import { describe, expect, it } from "vitest";
import { projectFiles, sketchNameOf } from "@/lib/sketch-project";

describe("sketchNameOf", () => {
  it.each([
    ["sketch.ino", "sketch"],
    ["Blink.ino", "Blink"],
    ["my-sketch_2.ino", "my-sketch_2"],
    ["Mein Sketch.ino", "Mein_Sketch"],
    ["Lüfter.ino", "L_fter"],
    ["_foo.ino", "sketch__foo"],
    [".ino", "sketch"],
    ["Blink", "Blink"],
  ])("%s -> %s", (input, expected) => {
    expect(sketchNameOf(input)).toBe(expected);
  });

  it("keeps at most 63 characters", () => {
    expect(sketchNameOf(`${"a".repeat(80)}.ino`)).toBe("a".repeat(63));
  });
});

describe("projectFiles", () => {
  it("puts the main file first as <name>.ino and keeps the header order", () => {
    const result = projectFiles([
      { name: "Blink.ino", content: "main" },
      { name: "b.h", content: "b" },
      { name: "a.h", content: "a" },
    ]);
    expect(result).toEqual({
      sketchName: "Blink",
      renamed: false,
      files: [
        { name: "Blink.ino", content: "main" },
        { name: "b.h", content: "b" },
        { name: "a.h", content: "a" },
      ],
    });
  });

  it("renames a main file the Arduino IDE would not accept", () => {
    const result = projectFiles([{ name: "Mein Sketch.ino", content: "x" }]);
    expect(result).toMatchObject({ sketchName: "Mein_Sketch", renamed: true });
    expect("files" in result && result.files[0]?.name).toBe("Mein_Sketch.ino");
  });

  it("names the file from the stem when the main tab has no .ino ending", () => {
    const result = projectFiles([{ name: "Blink", content: "x" }]);
    expect(result).toMatchObject({ sketchName: "Blink", renamed: true });
  });

  it("reports a header that is named like the new .ino file", () => {
    const result = projectFiles([
      { name: "Mein Sketch.ino", content: "x" },
      { name: "Mein_Sketch.ino", content: "y" },
    ]);
    expect(result).toEqual({ error: "A file named Mein_Sketch.ino already exists in the project." });
  });
});
