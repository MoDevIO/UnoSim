import { describe, expect, it } from "vitest";
import { buildActivityBody, buildActivityExcerpt } from "../../../../../server/services/tutor/uml/excerpt";
import { children, nodesNamed, readUmlSources, sourceLine } from "../../../../../server/services/tutor/uml/source";
import { context } from "./contract-fixtures";

function bodyOf(code: string) {
  const doc = readUmlSources(context(code))!.find(({ file }) => file === "main.ino")!;
  const fn = nodesNamed(doc, "FunctionDefinition")[0];
  const block = children(fn).find(({ name }) => name === "CompoundStatement")!;
  return { doc, block, result: buildActivityBody(doc, block) };
}
const wrap = (...lines: string[]) => `void f() {\n${lines.join("\n")}\n}`;

describe("buildActivityBody", () => {
  it("builds nothing for an empty body", () => {
    expect(bodyOf("void f() {}").result).toEqual({ ok: true, steps: [] });
  });

  it("groups plain statements into actions of up to six lines", () => {
    const three = bodyOf(wrap("a();", "b();", "c();")).result;
    expect(three).toMatchObject({ ok: true, steps: [{ type: "action", code: "a();\nb();\nc();" }] });
    const seven = bodyOf(wrap(...Array.from({ length: 7 }, (_, i) => `s${i}();`))).result;
    expect(seven.ok && seven.steps.map((step) => step.type === "action" && step.code.split("\n").length)).toEqual([6, 1]);
  });

  it.each([
    ["if/else", "if (a) { x(); } else { y(); }"],
    ["else if", "if (a) { x(); } else if (b) { y(); } else { z(); }"],
    ["if without braces", "if (a) x();"],
    ["while", "while (a) { x(); }"],
    ["for", "for (int i = 0; i < 3; i++) { x(); }"],
  ])("builds the same steps as the Tutor's excerpt for %s", (_name, statement) => {
    const { doc, block, result } = bodyOf(wrap(statement));
    const control = children(block).find(({ name }) => /Statement$/.test(name))!;
    expect(result).toEqual({ ok: true, steps: buildActivityExcerpt(doc, control) });
  });

  it.each([
    ["switch (x) { case 1: a(); break; }", "SwitchStatement"],
    ["do { a(); } while (x);", "DoStatement"],
    ["while (x) { break; }", "BreakStatement"],
    ["while (x) { continue; }", "ContinueStatement"],
  ])("names the unsupported statement %s", (statement, nodeName) => {
    const { doc, result } = bodyOf(wrap("a();", "b();", "c();", statement));
    expect(result).toMatchObject({ ok: false, detail: "statement" });
    if (!result.ok) {
      expect(result.node?.name).toBe(nodeName);
      expect(sourceLine(doc, result.node!.from)).toBe(5);
    }
  });

  it("rejects a return before another statement", () => {
    const { result } = bodyOf(wrap("return;", "a();"));
    expect(result).toMatchObject({ ok: false, detail: "return-not-last" });
    if (!result.ok) expect(result.node?.name).toBe("ReturnStatement");
  });

  it("rejects a for loop without a condition", () => {
    expect(bodyOf(wrap("for (;;) { x(); }")).result).toMatchObject({ ok: false, detail: "empty-loop" });
  });

  it("keeps the Tutor's shape for a loop with an empty statement as its body", () => {
    // The Tutor draws the lone ";" as an action; the editor's builder rejects it (code-activity.ts).
    expect(bodyOf(wrap("while (x);")).result).toMatchObject({
      ok: true,
      steps: [{ type: "loop", body: [{ type: "action", code: ";" }] }],
    });
  });

  it("rejects a statement of 400 characters", () => {
    const long = `x = ${Array.from({ length: 100 }, () => "abc").join(" + ")};`;
    expect(long.length).toBeGreaterThan(320);
    expect(bodyOf(wrap(long)).result).toMatchObject({ ok: false, detail: "too-long" });
  });

  it("lets comments between statements stay out of the actions", () => {
    const result = bodyOf(wrap("a(); // one", "/* two */", "b();")).result;
    expect(result.ok && result.steps).toHaveLength(1);
    expect(result.ok && result.steps[0]).toMatchObject({ type: "action", code: "a();\nb();" });
  });
});
