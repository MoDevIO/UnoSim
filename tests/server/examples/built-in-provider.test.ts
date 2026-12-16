import { describe, expect, it } from "vitest";
import { BuiltInProvider } from "../../../server/services/examples/built-in-provider";

describe("BuiltInProvider", () => {
  it("offers a sketch folder as one general example with its headers", async () => {
    const example = (await new BuiltInProvider().getExamples()).find((entry) => entry.main === "14-vector-star.ino");

    expect(example).toMatchObject({ category: "Built-in", board: "uno", source: "builtin" });
    expect(example?.files.map((file) => file.path)).toEqual([
      "14-vector-star/14-vector-star.ino",
      "14-vector-star/vector.h",
    ]);
    expect(example?.files[0]?.content).toContain('#include "vector.h"');
  });

  it("keeps single sketches general and library examples in their own category", async () => {
    const examples = await new BuiltInProvider().getExamples();

    expect(examples.find((entry) => entry.main === "01-blink.ino")).toMatchObject({ category: "Built-in", board: "uno" });
    const library = examples.find((entry) => entry.files[0]?.path.startsWith("libraries/"));
    expect(library?.category).toBe("libraries");
    expect(library?.board).toBeUndefined();
  });

  it("names a general example by its header and a library example by the library catalog", async () => {
    const examples = await new BuiltInProvider().getExamples();
    const titleOf = (main: string) => examples.find((entry) => entry.main === main)?.title;

    expect(titleOf("01-blink.ino")).toBe("01 Blink");
    expect(titleOf("11-eeprom-boot-counter.ino")).toBe("11 EEPROM boot counter");
    expect(titleOf("14-vector-star.ino")).toBe("14 Vector star");
    expect(titleOf("AUnitMinimal.ino")).toBe("AUnit minimal example");
    // Every general example starts with its number, so the menu keeps the tour in order.
    for (const example of examples.filter((entry) => entry.category === "Built-in")) {
      expect(example.title.slice(0, 3)).toBe(`${example.main.slice(0, 2)} `);
    }
  });

  it("takes the board of a general example from the Board line of its header, the Uno without one", async () => {
    const examples = await new BuiltInProvider().getExamples();
    const boardOf = (main: string) => examples.find((entry) => entry.main === main)?.board;

    expect(boardOf("16-mega-four-ports.ino")).toBe("mega2560");
    expect(boardOf("15-meteor-dodge.ino")).toBe("uno");
    expect(examples.filter((entry) => entry.category === "Built-in" && entry.board !== "uno").map((entry) => entry.main)).toEqual(["16-mega-four-ports.ino"]);
  });
});
