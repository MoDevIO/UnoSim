import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { activityExcerptProposal, buildActivityBody } from "../../../../../server/services/tutor/uml/excerpt";
import { exportTutorUml } from "../../../../../server/services/tutor/uml/export";
import { children, nodesNamed, readUmlSources } from "../../../../../server/services/tutor/uml/source";
import { TEMPERATURE_CONTROLLER } from "../support/aspect-fixtures";
import { activity, arduinoCycle, classes, sequence } from "./contract-fixtures";
import type { UmlActivityStep, UmlCodeContext, ValidUmlProposal } from "../../../../../shared/tutor-uml";

const loopSketch = `void setup() {}
void loop() {
  int n = 0;
  while (n < 3) {
    if (n == 1) {
      return;
    }
    n++;
  }
  for (int i = 0; i < 2; i++) {
    tick();
  }
}`;
const ctx = (code: string): UmlCodeContext => ({ question: "q", code, entryFile: "sketch.ino", board: "uno" });
const asValid = (value: unknown) => value as ValidUmlProposal;

const cases: Record<string, ValidUmlProposal> = {
  activity: asValid(activity),
  arduinoCycle: asValid(arduinoCycle),
  classes: asValid(classes),
  sequence: asValid(sequence),
  excerptElseIf: asValid(activityExcerptProposal(ctx(TEMPERATURE_CONTROLLER), "(temperature < TEMP_MIN)")),
  excerptError: asValid(activityExcerptProposal(ctx(TEMPERATURE_CONTROLLER), "(temperature < TEMP_MIN)", true)),
  excerptEnclosing: asValid(activityExcerptProposal(ctx(TEMPERATURE_CONTROLLER), "(raw == 0)")),
  excerptEnclosingError: asValid(activityExcerptProposal(ctx(TEMPERATURE_CONTROLLER), "(raw == 0)", true)),
  excerptWhile: asValid(activityExcerptProposal(ctx(loopSketch), "(n < 3)")),
  excerptFor: asValid(activityExcerptProposal(ctx(loopSketch), "(int i = 0; i < 2; i++)")),
};
/** The export text of each case before the options were added (taken from the code of that time). */
const golden: Record<string, string[]> = JSON.parse(readFileSync(new URL("export-golden.json", import.meta.url), "utf8"));

/** A function proposal built from the body of `f`, like the editor builds it. */
function functionProposal(code: string): ValidUmlProposal {
  const doc = readUmlSources({ ...ctx(code), headers: {} })![0];
  const fn = nodesNamed(doc, "FunctionDefinition")[0];
  const built = buildActivityBody(doc, children(fn).find(({ name }) => name === "CompoundStatement")!);
  if (!built.ok) throw new Error("no body");
  const steps: UmlActivityStep[] = built.steps;
  return asValid({ ...activity, scope: { file: "sketch.ino", startLine: 1, endLine: 9 }, body: steps });
}
const exportLines = (proposal: ValidUmlProposal, options = {}) => exportTutorUml(proposal, options).split("\n");

describe("export options", () => {
  it.each(Object.keys(cases))("leaves the export of %s as it was without options", (name) => {
    const proposal = cases[name];
    const lines = exportLines(proposal);
    expect(lines.slice(9, -1)).toEqual(golden[name].slice(9, -1));
    expect(lines).toEqual(golden[name]);
    expect(exportTutorUml(proposal, {})).toBe(exportTutorUml(proposal));
    expect(exportTutorUml(proposal, { language: "de" })).toBe(exportTutorUml(proposal));
  });

  it("labels the Arduino view in English", () => {
    const lines = exportLines(cases.arduinoCycle, { language: "en" });
    expect(lines).toContain("title Excerpt: Arduino setup/loop");
    expect(lines).toContain("repeat while () is ([always])");
    expect(lines.join("\n")).not.toMatch(/sonst|immer|Zeile|Ausschnitt|weiter nach/);
  });

  it.each(["activity", "excerptElseIf", "excerptError", "excerptEnclosing", "excerptWhile"])("has no German label left in English for %s", (name) => {
    const text = exportTutorUml(cases[name], { language: "en" });
    expect(text).not.toMatch(/sonst|immer|Zeile|Ausschnitt|weiter nach/);
  });

  it("words the excerpt titles and connector in English", () => {
    expect(exportLines(cases.excerptElseIf, { language: "en" }).find((line) => line.startsWith("title"))).toMatch(/^title Excerpt: Lines \d+ to \d+$/);
    expect(exportLines(cases.excerptError, { language: "en" }).find((line) => line.startsWith("title"))).toMatch(/^title Excerpt with one built-in error: /);
    expect(exportLines(cases.excerptElseIf, { language: "en" }).join("\n")).toContain("continues after line");
  });

  it("replaces the Arduino title with one title line", () => {
    const lines = exportLines(cases.arduinoCycle, { title: "Ablauf: setup() und loop()" });
    expect(lines.filter((line) => line.startsWith("title"))).toEqual([
      "title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>",
    ]);
  });

  it("puts the title right after start in a function diagram", () => {
    const lines = exportLines(cases.activity, { title: "Ablauf: run()" });
    expect(lines[lines.indexOf("start") + 1]).toBe("title Ablauf<U+003A> run<U+0028><U+0029>");
    expect(lines.filter((line) => line.startsWith("title"))).toHaveLength(1);
  });

  const fromStart = (code: string, options: object) => {
    const lines = exportLines(functionProposal(code), options);
    return lines.slice(lines.indexOf("start"));
  };
  const EARLY = "int f() {\n  if (a) { return 1; }\n  x();\n  return 2;\n}";

  it("ends a returning path in its own final node, and the function in one more", () => {
    expect(fromStart(EARLY, { returnsEndPaths: true })).toEqual([
      "start",
      "if () then ([a])",
      ":return 1<U+003B>;",
      "stop",
      "else ([sonst])",
      "endif",
      ":x<U+0028><U+0029><U+003B>;",
      ":return 2<U+003B>;",
      "stop",
      "@enduml",
    ]);
  });

  it("joins branches that all return in merge diamonds before one final node", () => {
    const lines = fromStart("int f() {\n  if (a) { return 1; } else { return 2; }\n}", { returnsEndPaths: true });
    expect(lines).toEqual([
      "start",
      "switch ()",
      "case ([a])",
      ":return 1<U+003B>;",
      "case ([sonst])",
      ":return 2<U+003B>;",
      "endswitch",
      "stop",
      "@enduml",
    ]);
    expect(lines.filter((line) => line === "stop")).toHaveLength(1);
  });

  it("draws a function without an early return as it does without the option", () => {
    for (const code of ["int f() {\n  if (a) { x(); }\n  return 2;\n}", "void f() {\n  if (a) { x(); }\n  y();\n}"])
      expect(fromStart(code, { returnsEndPaths: true })).toEqual(fromStart(code, {}));
  });

  it("without the option a function keeps the plain shape", () => {
    expect(fromStart(EARLY, {}).filter((line) => line === "stop")).toHaveLength(1);
  });

  it("does not touch the Arduino view or excerpts", () => {
    for (const name of ["arduinoCycle", "excerptElseIf", "excerptEnclosing", "excerptError"])
      expect(exportTutorUml(cases[name], { returnsEndPaths: true })).toBe(exportTutorUml(cases[name]));
  });
});
