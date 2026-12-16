import { describe, expect, it } from "vitest";
import { buildCodeActivity } from "../../../../../server/services/tutor/uml/code-activity";
import { exportTutorUml } from "../../../../../server/services/tutor/uml/export";
import { UML_RENDERER_REVISION } from "../../../../../server/services/tutor/uml/limits";
import { TutorUmlRenderer } from "../../../../../server/services/tutor/uml/renderer";
import type { CodeActivityTarget } from "../../../../../shared/code-activity";
import type { TutorLanguage } from "../../../../../shared/tutor-language";

const renderer = new TutorUmlRenderer();
const SKETCH: CodeActivityTarget = { kind: "sketch" };
const BLINK = "void setup() {\n  pinMode(13, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);\n}";

async function draw(code: string, target: CodeActivityTarget = SKETCH, language?: TutorLanguage) {
  const result = buildCodeActivity({ code, entryFile: "main.ino", ...(language ? { language } : {}) }, target);
  if (!result.ok) throw new Error(`unsupported: ${JSON.stringify(result.problem)}`);
  return renderer.render(exportTutorUml(result.proposal, result.exportOptions), "activity");
}
const within = (image: { width: number; height: number }) => {
  expect(image.width).toBeLessThanOrEqual(2400);
  expect(image.height).toBeLessThanOrEqual(4000);
};
const FIRST_FUNCTION: CodeActivityTarget = { kind: "function", file: "main.ino", line: 1, name: "f" };

describe("the editor's diagrams with the real pinned renderer", () => {
  it("renders blink within the limits", async () => {
    const image = await draw(BLINK);
    within(image);
    expect(image.rendererRevision).toBe(UML_RENDERER_REVISION);
  });

  it.each([
    ["early return in a branch", "int f(int a) {\n  if (a) { return 1; }\n  x();\n  return 2;\n}"],
    ["all branches return", "int f(int a) {\n  if (a) { return 1; } else { return 2; }\n}"],
    ["nested early return", "int f(int a, int b) {\n  if (a) {\n    if (b) { return 1; }\n    x();\n  }\n  return 2;\n}"],
  ])("renders a function with %s in both languages", async (_name, code) => {
    for (const language of ["de", "en"] as const) within(await draw(code, FIRST_FUNCTION, language));
  });

  it("renders a sketch with a constant define and shows the title as readable text", async () => {
    const image = await draw("#define LED 13\n#include <Servo.h>\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() { digitalWrite(LED, HIGH); }");
    within(image);
    expect(image.svg).toContain("Ablauf: setup() und loop()");
  });

  it("renders three for loops in a row", async () => {
    const loops = [0, 1, 2].map((i) => `  for (int p${i} = 2; p${i} < 5; p${i}++) {\n    pinMode(p${i}, OUTPUT);\n  }`).join("\n");
    within(await draw(`void setup() {\n${loops}\n}\nvoid loop() {}`));
  });

  it("renders a sketch at the node limit within ten seconds", async () => {
    const sketch = (count: number) =>
      `void setup() {}\nvoid loop() {\n${Array.from({ length: count }, (_, i) => (i % 2 ? "  while (a) { x(); }" : "  if (a) { x(); }")).join("\n")}\n}`;
    let count = 1;
    while (buildCodeActivity({ code: sketch(count + 1), entryFile: "main.ino" }, SKETCH).ok) count++;
    const started = Date.now();
    within(await draw(sketch(count)));
    expect(Date.now() - started).toBeLessThan(10_000);
  }, 15_000);
});
