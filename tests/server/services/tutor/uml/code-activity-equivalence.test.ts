import { describe, expect, it } from "vitest";
import { buildCodeActivity } from "../../../../../server/services/tutor/uml/code-activity";
import { activityExcerptProposal } from "../../../../../server/services/tutor/uml/excerpt";
import { exportTutorUml } from "../../../../../server/services/tutor/uml/export";
import { validateTutorUmlProposal } from "../../../../../server/services/tutor/uml/validate";
import { activity, activityCode, arduinoCode, arduinoCycle, context } from "./contract-fixtures";
import type { CodeActivityTarget } from "../../../../../shared/code-activity";
import type { TutorLanguage } from "../../../../../shared/tutor-language";

const SKETCH: CodeActivityTarget = { kind: "sketch" };
const built = (code: string, target: CodeActivityTarget = SKETCH, language?: TutorLanguage) => {
  const result = buildCodeActivity({ code, entryFile: "main.ino", ...(language ? { language } : {}) }, target);
  if (!result.ok) throw new Error(JSON.stringify(result.problem));
  return result;
};
const checked = (proposal: unknown, code: string) => {
  const result = validateTutorUmlProposal(proposal, context(code));
  if (!result.ok || result.proposal.status !== "diagram") throw new Error("valid proposal expected");
  return result.proposal;
};
const lineDiff = (left: string, right: string) => {
  const a = left.split("\n");
  const b = right.split("\n");
  expect(a).toHaveLength(b.length);
  return a.flatMap((line, index) => (line === b[index] ? [] : [[line, b[index]]]));
};
const view = (value: unknown) => value as Record<string, any>;

describe("the editor's diagram equals the Tutor's", () => {
  it("builds the Arduino view of the Tutor's fixture", () => {
    const proposal = view(built(arduinoCode).proposal);
    expect(proposal.setup).toEqual(arduinoCycle.setup);
    expect(proposal.loop).toEqual(arduinoCycle.loop);
    expect(proposal.scope).toEqual(arduinoCycle.scope);
  });

  it("passes the Tutor's own validation", () => {
    const { proposal } = built(arduinoCode);
    expect(validateTutorUmlProposal({ ...view(proposal), purpose: arduinoCycle.purpose }, context(arduinoCode)).ok).toBe(true);
  });

  it("exports byte for byte what the Tutor exports, without options", () => {
    const { proposal } = built(arduinoCode);
    const tutor = checked(arduinoCycle, arduinoCode);
    expect(exportTutorUml(proposal)).toBe(exportTutorUml(tutor));
  });

  it("differs from the Tutor's export in the title line only", () => {
    const { proposal, exportOptions } = built(arduinoCode);
    const diff = lineDiff(exportTutorUml(proposal, exportOptions), exportTutorUml(checked(arduinoCycle, arduinoCode)));
    expect(diff).toEqual([["title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>", "title Ausschnitt: Arduino setup/loop"]]);
  });

  it("builds a function like the Tutor's function fixture", () => {
    const result = built(activityCode, { kind: "function", file: "main.ino", line: 1, name: "run" });
    expect(view(result.proposal).body).toEqual(activity.body);
    const tutor = checked(activity, activityCode);
    expect(exportTutorUml(result.proposal)).toBe(exportTutorUml(tutor));
    const withOptions = exportTutorUml(result.proposal, result.exportOptions).split("\n");
    const plain = exportTutorUml(tutor).split("\n");
    const title = withOptions.filter((line) => line.startsWith("title"));
    expect(title).toEqual(["title Ablauf<U+003A> run<U+0028><U+0029>"]);
    expect(withOptions.filter((line) => !line.startsWith("title"))).toEqual(plain);
  });

  it("draws an early return as the Tutor's excerpt of the same if statement", () => {
    const code = "void f() {\n  if (ready) {\n    return;\n  }\n}\nvoid setup() {}\nvoid loop() {}";
    const result = built(code, { kind: "function", file: "main.ino", line: 1, name: "f" });
    const own = exportTutorUml(result.proposal, result.exportOptions).split("\n");
    const excerpt = activityExcerptProposal(context(code), "(ready)");
    const tutor = exportTutorUml(checked(excerpt, code)).split("\n");
    const decision = (lines: string[], last: string) =>
      lines.slice(lines.findIndex((line) => line.startsWith("title")) + 1, lines.lastIndexOf(last));
    expect(decision(own, "stop")).toEqual(decision(tutor, "(A)"));
    expect(decision(own, "stop")[0]).toBe("if () then ([ready])");
  });

  it("builds the same first step as the Tutor's excerpt of an if in loop()", () => {
    const code = "void setup() {}\nvoid loop() {\n  if (digitalRead(2) == HIGH) {\n    on();\n  } else {\n    off();\n  }\n}";
    const excerpt = activityExcerptProposal(context(code), "(digitalRead(2) == HIGH)");
    expect(view(built(code).proposal).loop.body[0]).toEqual(excerpt!.body[0]);
  });

  // setup() and loop() name partitions, padded so that the arrow into a narrow frame passes beside the name.
  const SETUP_FRAME = `partition "setup<U+0028><U+0029>${"<U+00A0>".repeat(14)}" {`;
  const LOOP_FRAME = `partition "loop<U+0028><U+0029>${"<U+00A0>".repeat(14)}" {`;
  const ELSE_IF = "void setup() {\n  Serial.begin(9600);\n}\nvoid loop() {\n  if (a < 1) {\n    x();\n  } else if (a < 2) {\n    y();\n  } else {\n    z();\n  }\n}";
  const GOLDEN = [
    "start",
    "title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>",
    SETUP_FRAME,
    ":Serial<U+002E>begin<U+0028>9600<U+0029><U+003B>;",
    "}",
    "repeat",
    LOOP_FRAME,
    "switch ()",
    "case ([a <U+003C> 1])",
    ":x<U+0028><U+0029><U+003B>;",
    "case ([sonst])",
    "switch ()",
    "case ([a <U+003C> 2])",
    ":y<U+0028><U+0029><U+003B>;",
    "case ([sonst])",
    ":z<U+0028><U+0029><U+003B>;",
    "endswitch",
    "endswitch",
    "}",
    "repeat while () is ([immer])",
    "detach",
    "@enduml",
  ];
  const afterPreamble = (text: string) => text.split("\n").slice(text.split("\n").indexOf("start"));

  it("exports an else-if sketch as the reviewed text", () => {
    const { proposal, exportOptions } = built(ELSE_IF);
    expect(afterPreamble(exportTutorUml(proposal, exportOptions))).toEqual(GOLDEN);
  });

  it("draws an empty setup() as the arrow alone and an empty loop() as its frame", () => {
    const fromStart = (code: string) => {
      const { proposal, exportOptions } = built(code);
      return afterPreamble(exportTutorUml(proposal, exportOptions));
    };
    expect(fromStart("void setup() {}\nvoid loop() {\n  x();\n}")).toEqual([
      "start",
      "title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>",
      "repeat",
      LOOP_FRAME,
      ":x<U+0028><U+0029><U+003B>;",
      "}",
      "repeat while () is ([immer])",
      "detach",
      "@enduml",
    ]);
    expect(fromStart("void setup() {\n  x();\n}\nvoid loop() {}")).toEqual([
      "start",
      "title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>",
      SETUP_FRAME,
      ":x<U+0028><U+0029><U+003B>;",
      "}",
      "repeat",
      LOOP_FRAME,
      "}",
      "repeat while () is ([immer])",
      "detach",
      "@enduml",
    ]);
  });

  it("exports the same sketch in English with only the labels and the title changed", () => {
    const { proposal, exportOptions } = built(ELSE_IF, SKETCH, "en");
    const english = afterPreamble(exportTutorUml(proposal, exportOptions));
    expect(english).toEqual(
      GOLDEN.map((line) =>
        line
          .replace("([sonst])", "([else])")
          .replace("([immer])", "([always])")
          .replace("Ablauf<U+003A> setup<U+0028><U+0029> und loop", "Flow<U+003A> setup<U+0028><U+0029> and loop"),
      ),
    );
  });
});
