import { describe, expect, it } from "vitest";
import { createNewSketch, NEW_SKETCH_TEMPLATE, newSketchName } from "@/lib/new-sketch";

describe("new sketch", () => {
  it("holds the Arduino IDE 2 template character for character", () => {
    expect(NEW_SKETCH_TEMPLATE).toBe(
      "void setup() {\n  // put your setup code here, to run once:\n\n}\n\n"
        + "void loop() {\n  // put your main code here, to run repeatedly:\n\n}\n",
    );
  });

  it("names the sketch after the local day like the IDE", () => {
    expect(newSketchName(new Date(2026, 11, 17, 23, 59))).toBe("sketch_dec17a.ino");
    expect(newSketchName(new Date(2027, 0, 5, 0, 0))).toBe("sketch_jan5a.ino");
  });

  it("moves to the next letter past names that are open", () => {
    const day = new Date(2026, 11, 17);
    expect(newSketchName(day, ["sketch_dec17a.ino"])).toBe("sketch_dec17b.ino");
    expect(newSketchName(day, ["sketch_dec17a.ino", "sketch_dec17b.ino", "notes.h"])).toBe("sketch_dec17c.ino");
    expect(newSketchName(day, ["sketch.ino"])).toBe("sketch_dec17a.ino");
  });

  it("keeps the last letter when every letter of the day is open", () => {
    const open = [..."abcdefghijklmnopqrstuvwxyz"].map((letter) => `sketch_dec17${letter}.ino`);
    expect(newSketchName(new Date(2026, 11, 17), open)).toBe("sketch_dec17z.ino");
  });

  it("creates one file with name and template", () => {
    expect(createNewSketch(new Date(2026, 11, 17))).toEqual({ name: "sketch_dec17a.ino", content: NEW_SKETCH_TEMPLATE });
  });
});
