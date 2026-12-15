import { describe, expect, it } from "vitest";
import { BuiltInProvider } from "../../../server/services/examples/built-in-provider";

describe("BuiltInProvider", () => {
  it("offers a sketch folder as one general example with its headers", async () => {
    const example = (await new BuiltInProvider().getExamples()).find((entry) => entry.main === "11-vector-star.ino");

    expect(example).toMatchObject({ category: "Built-in", board: "uno", source: "builtin" });
    expect(example?.files.map((file) => file.path)).toEqual([
      "11-vector-star/11-vector-star.ino",
      "11-vector-star/vector.h",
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
});
