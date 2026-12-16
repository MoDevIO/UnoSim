import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { codeActivityProblemSchema, codeActivityResponseSchema, type CodeActivityTarget } from "../../../../../shared/code-activity";
import { buildCodeActivity, type CodeActivityInput } from "../../../../../server/services/tutor/uml/code-activity";
import { children, nodesNamed, readUmlSources } from "../../../../../server/services/tutor/uml/source";

const SKETCH: CodeActivityTarget = { kind: "sketch" };
const build = (code: string, target: CodeActivityTarget = SKETCH, extra: Partial<CodeActivityInput> = {}) =>
  buildCodeActivity({ code, entryFile: "main.ino", ...extra }, target);
const sketchOf = (setup: string, loop: string, before = "") => `${before}void setup() {\n${setup}\n}\nvoid loop() {\n${loop}\n}`;
const fnTarget = (line: number, file = "main.ino", name = "f"): CodeActivityTarget => ({ kind: "function", file, line, name });

function proposalOf(result: ReturnType<typeof build>) {
  if (!result.ok) throw new Error(`unsupported: ${JSON.stringify(result.problem)}`);
  return result.proposal as unknown as Record<string, any>;
}

describe("buildCodeActivity: sketch", () => {
  it("draws blink as one setup action and one four-line loop action", () => {
    const result = build(sketchOf("  pinMode(13, OUTPUT);", "  digitalWrite(13, HIGH);\n  delay(500);\n  digitalWrite(13, LOW);\n  delay(500);"));
    const proposal = proposalOf(result);
    expect(proposal.runtime).toBe("arduino-setup-loop");
    expect(proposal.setup.body).toHaveLength(1);
    expect(proposal.loop.body).toHaveLength(1);
    expect(proposal.loop.body[0].code.split("\n")).toHaveLength(4);
    expect(proposal.scope).toEqual({ file: "main.ino", startLine: 1, endLine: 9 });
  });

  it("accepts empty callbacks, also both empty", () => {
    expect(proposalOf(build("void setup() {}\nvoid loop() {}")).loop.body).toEqual([]);
    expect(proposalOf(build(sketchOf("  a();", ""))).loop.body).toEqual([]);
  });

  it("accepts void setup(void)", () => {
    expect(build("void setup(void) {}\nvoid loop(void) {}").ok).toBe(true);
  });

  it("builds branches and loops without outer parentheses around conditions", () => {
    const body = proposalOf(build(sketchOf("", "  if (a > 1) { x(); } else if (b) { y(); } else { z(); }\n  while (c) { for (int i = 0; i < 3; i++) { w(); } }"))).loop.body;
    expect(body[0]).toMatchObject({ type: "decision", condition: "a > 1", whenFalse: [{ type: "decision", condition: "b" }] });
    expect(body[1]).toMatchObject({ type: "loop", condition: "c" });
    expect(body[1].body[0]).toMatchObject({ type: "action", code: "int i = 0;" });
    expect(body[1].body[1]).toMatchObject({ type: "loop", condition: "i < 3" });
  });

  it("allows a return as the last statement of loop()", () => {
    const body = proposalOf(build(sketchOf("", "  x();\n  return;"))).loop.body;
    expect(body.at(-1).code).toBe("return;");
  });

  it.each(["nano", "mega2560"])("accepts the board %s", (board) => {
    expect(build("void setup() {}\nvoid loop() {}", SKETCH, { board }).ok).toBe(true);
  });

  it("defaults to the Uno", () => {
    expect(build("void setup() {}\nvoid loop() {}").ok).toBe(true);
  });

  it("accepts a quoted header that was sent along", () => {
    const result = build('#include "pins.h"\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() {}', SKETCH, {
      headers: [{ name: "pins.h", content: "#ifndef PINS_H\n#define PINS_H\nint helper();\n#endif\n" }],
    });
    expect(result.ok).toBe(true);
  });

  it("accepts member calls and calls of own functions", () => {
    expect(build(sketchOf("  lcd.print(1);", "  blink();\n  Serial.println(x);", "void blink() {}\n")).ok).toBe(true);
  });

  it("accepts constant defines and library includes and keeps the code as written", () => {
    const result = build("#define LED 13\n#include <Servo.h>\nvoid setup() { pinMode(LED, OUTPUT); }\nvoid loop() {}");
    expect(proposalOf(result).setup.body[0].code).toBe("pinMode(LED, OUTPUT);");
  });

  it("sets the editor title and the language for the sketch", () => {
    const code = "void setup() {}\nvoid loop() {}";
    const german = build(code);
    expect(german.ok && german.exportOptions).toEqual({ title: "Ablauf: setup() und loop()", language: "de" });
    const english = build(code, SKETCH, { language: "en" });
    expect(english.ok && english.exportOptions).toEqual({ title: "Flow: setup() and loop()", language: "en" });
  });
});

describe("buildCodeActivity: sketches that cannot be drawn", () => {
  const problem = (code: string, extra: Partial<CodeActivityInput> = {}, target: CodeActivityTarget = SKETCH) => {
    const result = build(code, target, extra);
    if (result.ok) throw new Error("expected unsupported");
    return result.problem;
  };
  const withBody = (loop: string) => sketchOf("", loop);

  it("reports a syntax error with its line", () => {
    expect(problem("void setup() {\n  a();\n  int x = ;\n}\nvoid loop() {}")).toMatchObject({ reason: "syntax", line: 3 });
  });

  it.each([
    ["#define MAX(a,b) ((a)>(b)?(a):(b))\nvoid setup() {}\nvoid loop() {}", 1],
    ["void setup() {}\n#define BEGIN {\nvoid loop() {}", 2],
    ["void setup() {}\n#ifdef DEBUG\nvoid loop() {}", 2],
  ])("reports the preprocessor line of %j", (code, line) => {
    expect(problem(code)).toMatchObject({ reason: "preprocessor", line });
  });

  it.each([
    ["no loop", "void setup() {}"],
    ["two setups", "void setup() {}\nvoid setup() {}\nvoid loop() {}"],
    ["int loop", "void setup() {}\nint loop() { return 1; }"],
    ["loop with parameter", "void setup() {}\nvoid loop(int x) {}"],
  ])("needs the callbacks: %s", (_name, code) => {
    expect(problem(code).reason).toBe("missing-callbacks");
  });

  it("needs setup in the main file, not in a header", () => {
    expect(problem("void loop() {}", { headers: [{ name: "a.h", content: "void setup() {}" }] }).reason).toBe("missing-callbacks");
  });

  it.each(["main", "serialEvent"])("rejects a runtime override %s with its line", (name) => {
    expect(problem(`void setup() {}\nvoid loop() {}\n\n\n\n\nint ${name}() { return 0; }`)).toMatchObject({
      reason: "runtime-override",
      name,
      file: "main.ino",
      line: 7,
    });
  });

  it("rejects setup or loop used as a value", () => {
    expect(problem("void setup() {}\nvoid loop() {}\nauto f = loop;")).toMatchObject({ reason: "callback-reference", line: 3 });
  });

  it("rejects an unsupported board", () => {
    expect(problem("void setup() {}\nvoid loop() {}", { board: "attiny85" }).reason).toBe("unsupported-board");
  });

  it.each([
    ["switch (x) { case 1: a(); break; }", "switch"],
    ["do { a(); } while (x);", "do-while"],
    ["while (x) { break; }", "break"],
    ["while (x) { continue; }", "continue"],
  ])("names the unsupported statement %s", (statement, keyword) => {
    expect(problem(sketchOf("", `  a();\n  ${statement}`))).toMatchObject({
      reason: "unsupported-statement",
      detail: "statement",
      statement: keyword,
      file: "main.ino",
      line: 6,
    });
  });

  it.each([
    ["for (;;) { x(); }", "empty-loop"],
    ["while (x);", "empty-loop"],
    [`y = ${Array.from({ length: 120 }, () => "abc").join(" + ")};`, "too-long"],
  ])("rejects %#: %s", (statement, detail) => {
    expect(problem(withBody(`  ${statement}`))).toMatchObject({ reason: "unsupported-statement", detail });
  });

  it("rejects a return inside a branch of loop() or setup()", () => {
    expect(problem(withBody("  if (!ready) {\n    return;\n  }\n  go();"))).toMatchObject({
      reason: "nested-return",
      detail: "in-callback",
      line: 6,
    });
    expect(problem(sketchOf("  if (!ready) {\n    return;\n  }\n  go();", ""))).toMatchObject({
      reason: "nested-return",
      detail: "in-callback",
      line: 3,
    });
  });

  it("reports an error in a header against the header", () => {
    expect(problem("void setup() {}\nvoid loop() {}", { headers: [{ name: "a.h", content: "int a();\nint b = ;" }] })).toMatchObject({
      reason: "syntax",
      file: "a.h",
      line: 2,
    });
  });

  it("rejects a sketch above the node limit", () => {
    const many = Array.from({ length: 21 }, () => "  if (a) { x(); }").join("\n");
    expect(problem(withBody(many)).reason).toBe("too-large");
  });
});

describe("buildCodeActivity: functions and the list of targets", () => {
  const code = `void setup() {}
void loop() {}
class K { public: void m() {} };
void decl();
void blinkTwice() {
  a();
  b();
}
int sum(int a, int b) { return a + b; }
`;
  const headers = [{ name: "util.h", content: "int helper() {\n  return 1;\n}\n" }];

  it("lists the sketch first, then the free functions of the main file and the headers", () => {
    const result = build(code, SKETCH, { headers });
    expect(result.targets).toEqual([
      { target: { kind: "sketch" }, label: "setup() / loop()" },
      { target: { kind: "function", file: "main.ino", line: 5, name: "blinkTwice" }, label: "blinkTwice()" },
      { target: { kind: "function", file: "main.ino", line: 9, name: "sum" }, label: "sum()" },
      { target: { kind: "function", file: "util.h", line: 1, name: "helper" }, label: "helper() – util.h" },
    ]);
  });

  it("draws the selected function with its lines as scope and no runtime", () => {
    const proposal = proposalOf(build(code, fnTarget(5, "main.ino", "blinkTwice")));
    expect(proposal.runtime).toBeUndefined();
    expect(proposal.scope).toEqual({ file: "main.ino", startLine: 5, endLine: 8 });
    expect(proposal.body).toMatchObject([{ type: "action", code: "a();\nb();" }]);
  });

  it("draws a function in a header", () => {
    expect(proposalOf(build(code, fnTarget(1, "util.h", "helper"), { headers })).scope.file).toBe("util.h");
  });

  it("ends a function with a return value in a return action", () => {
    expect(proposalOf(build(code, fnTarget(9, "main.ino", "sum"))).body.at(-1).code).toBe("return a + b;");
  });

  it.each([
    ["early return in a branch", "int f() {\n  if (a) { return 1; }\n  return 2;\n}"],
    ["all branches return", "int f() {\n  if (a) { return 1; } else { return 2; }\n}"],
    ["nested early return", "int f() {\n  if (a) {\n    if (b) { return 1; }\n    x();\n  }\n  return 2;\n}"],
  ])("accepts %s and asks for return paths", (_name, source) => {
    const result = build(`${source}\n`, fnTarget(1));
    expect(result.ok && result.exportOptions).toEqual({ title: "Flow: f()".replace("Flow", "Ablauf"), language: "de", returnsEndPaths: true });
  });

  it.each(["while (i < 3) {\n    if (a[i]) { return i; }\n    i++;\n  }", "for (int i = 0; i < 3; i++) {\n    if (a[i]) { return i; }\n  }"])(
    "rejects a return inside the loop %#",
    (loop) => {
      const result = build(`int f() {\n  ${loop}\n  return -1;\n}`, fnTarget(1));
      expect(!result.ok && result.problem).toMatchObject({ reason: "nested-return", detail: "in-loop", line: 3 });
    },
  );

  it("rejects code behind a decision whose branches all return", () => {
    const result = build("int f() {\n  if (a) { return 1; } else { return 2; }\n  x();\n}", fnTarget(1));
    expect(!result.ok && result.problem).toMatchObject({ reason: "unsupported-statement", detail: "unreachable", line: 3 });
  });

  it.each([
    ["a wrong line", fnTarget(6, "main.ino", "blinkTwice")],
    ["a wrong file", fnTarget(5, "other.h", "blinkTwice")],
    ["loop", fnTarget(2, "main.ino", "loop")],
  ])("reports target-missing for %s", (_name, target) => {
    const result = build(code, target);
    expect(!result.ok && result.problem.reason).toBe("target-missing");
  });

  it("lists the functions although the sketch itself cannot be drawn", () => {
    const result = build("void setup() {}\nvoid helper() { a(); }", SKETCH);
    expect(!result.ok && result.problem.reason).toBe("missing-callbacks");
    expect(result.targets.map(({ label }) => label)).toEqual(["setup() / loop()", "helper()"]);
  });

  it("lists only the sketch when the sources are unreadable", () => {
    const result = build("void setup() { int x = ; }\nvoid helper() {}", SKETCH);
    expect(result.targets).toEqual([{ target: { kind: "sketch" }, label: "setup() / loop()" }]);
  });
});

describe("buildCodeActivity: robustness over the bundled examples", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((name) => {
      const path = join(dir, name);
      return statSync(path).isDirectory() ? files(path) : [path];
    });
  const all = files("public/examples");

  it("never throws and gives a known reason", () => {
    for (const path of all.filter((file) => file.endsWith(".ino"))) {
      const headers = all
        .filter((file) => file.endsWith(".h") && dirname(file) === dirname(path))
        .map((file) => ({ name: file.slice(dirname(file).length + 1), content: readFileSync(file, "utf8") }));
      const input = { code: readFileSync(path, "utf8"), entryFile: "main.ino", headers };
      const result = buildCodeActivity(input, SKETCH);
      if (!result.ok) expect(codeActivityProblemSchema.safeParse(result.problem).success, path).toBe(true);
      for (const { target } of result.targets) expect(() => buildCodeActivity(input, target), path).not.toThrow();
    }
  });

  it("draws the blink example", () => {
    expect(build(readFileSync("public/examples/01-blink.ino", "utf8")).ok).toBe(true);
  });

  // The tour of the built-in examples points to the Activity diagram (13 traffic light); none of them may fail there.
  it("draws every general built-in example and each of its functions", () => {
    const general = all.filter((file) => file.endsWith(".ino") && !file.includes("libraries"));
    expect(general.length).toBeGreaterThanOrEqual(15);
    for (const path of general) {
      const headers = all
        .filter((file) => file.endsWith(".h") && dirname(file) === dirname(path))
        .map((file) => ({ name: file.slice(dirname(file).length + 1), content: readFileSync(file, "utf8") }));
      const input = { code: readFileSync(path, "utf8"), entryFile: "main.ino", headers };
      const sketch = buildCodeActivity(input, SKETCH);
      expect(sketch.ok ? "ok" : sketch.problem, path).toBe("ok");
      for (const { target, label } of sketch.targets) {
        const result = buildCodeActivity(input, target);
        expect(result.ok ? "ok" : result.problem, `${path} ${label}`).toBe("ok");
      }
    }
  });

  it("keeps the Lezer node names the keyword table relies on", () => {
    const doc = readUmlSources({
      question: "q",
      entryFile: "main.ino",
      board: "uno",
      code: "void f() { switch (x) { case 1: break; } do { } while (x); while (1) { break; continue; } goto l; l: ; try { } catch (...) { } }",
    })?.[0];
    const names = new Set(doc?.nodes.map(({ name }) => name));
    for (const name of ["SwitchStatement", "DoStatement", "BreakStatement", "ContinueStatement", "GotoStatement", "LabeledStatement"])
      expect(names.has(name), name).toBe(true);
    expect(children(nodesNamed(doc!, "FunctionDefinition")[0]).length).toBeGreaterThan(0);
  });
});

describe("buildCodeActivity: review findings", () => {
  const problem = (code: string, target: CodeActivityTarget = SKETCH, extra: Partial<CodeActivityInput> = {}) => {
    const result = build(code, target, extra);
    if (result.ok) throw new Error("expected unsupported");
    return result.problem;
  };

  it.each([
    ["a line comment", "void setup() // init\n{\n}\nvoid loop() /* run */ {\n}"],
    ["a block comment", "void setup() /* init */ {}\nvoid loop() /* a */ /* b */ {}"],
  ])("accepts %s between the signature and the body", (_name, code) => {
    expect(build(code).ok).toBe(true);
  });

  it("keeps every target and problem within the response schema", () => {
    const header = `${"h".repeat(125)}.h`;
    const longName = "n".repeat(70);
    const result = build("void setup() {}\nvoid loop() {}", SKETCH, { headers: [{ name: header, content: `int ${longName}() { return 1; }\nint ${"m".repeat(101)}() { return 2; }` }] });
    expect(codeActivityResponseSchema.safeParse({ status: "diagram", target: SKETCH, targets: result.targets, image: { svg: "<svg/>", width: 1, height: 1, bytes: 6, rendererRevision: "x" } }).success).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.targets.map(({ label }) => label.length).every((length) => length <= 200)).toBe(true);
    expect(result.targets).toHaveLength(2);
  });

  it("truncates a label to 200 characters and leaves out a file name above 180", () => {
    const long = build("void setup() {}\nvoid loop() {}", SKETCH, { headers: [{ name: `${"a".repeat(150)}.h`, content: `int ${"n".repeat(95)}() { return 1; }` }] });
    expect(long.targets[1].label).toHaveLength(200);
    expect(long.targets[1].label.endsWith("…")).toBe(true);
    const tooLong = build("void setup() {}\nvoid loop() {}", SKETCH, { headers: [{ name: `${"a".repeat(190)}.h`, content: "int f() { return 1; }" }] });
    expect(tooLong.targets).toHaveLength(1);
    const bad = problem("void setup() {}\nvoid loop() {}", SKETCH, { headers: [{ name: `${"a".repeat(190)}.h`, content: "int f( {" }] });
    expect(codeActivityProblemSchema.safeParse(bad).success).toBe(true);
    expect(bad).toMatchObject({ reason: "syntax", line: 1 });
  });

  it("tells apart two functions on one line by their name", () => {
    const code = "int f() { return 1; } int g() { return 2; }\nvoid setup() {}\nvoid loop() {}";
    const targets = build(code).targets;
    expect(targets.map(({ label }) => label)).toEqual(["setup() / loop()", "f()", "g()"]);
    const g = proposalOf(build(code, { kind: "function", file: "main.ino", line: 1, name: "g" }));
    expect(g.body[0].code).toBe("return 2;");
    expect(proposalOf(build(code, { kind: "function", file: "main.ino", line: 1, name: "f" })).body[0].code).toBe("return 1;");
    expect(problem(code, { kind: "function", file: "main.ino", line: 1, name: "h" }).reason).toBe("target-missing");
  });

  it("calls a loop whose whole body is the empty statement an empty loop, naming while or for", () => {
    expect(problem(sketchOf("", "  while (x);"))).toMatchObject({ detail: "empty-loop", statement: "while", line: 5 });
    expect(problem(sketchOf("", "  for (int i = 0; i < 3; i++);"))).toMatchObject({ detail: "empty-loop", statement: "for" });
  });

  it("calls an empty statement elsewhere an empty statement", () => {
    expect(problem(sketchOf("", "  if (x);\n  y();"))).toMatchObject({ reason: "unsupported-statement", detail: "empty-statement", line: 5 });
    expect(problem(sketchOf("", "  while (x) {\n    ;\n    y();\n  }"))).toMatchObject({ detail: "empty-statement" });
  });

  it("words a nested block and a throw as readable keywords, never as parser node names", () => {
    expect(problem(sketchOf("", "  a();\n  {\n    b();\n  }"))).toMatchObject({ statement: "block", line: 6 });
    expect(problem(sketchOf("", "  throw 1;"))).toMatchObject({ statement: "throw" });
    expect(problem(sketchOf("", "  a: b();"))).toMatchObject({ statement: "label" });
  });
});

describe("buildCodeActivity: operators and declarators the C++ grammar misreads", () => {
  it("reads ~ before a name as the bitwise NOT and keeps it as written", () => {
    const loop = "  x = ~y;\n  PORTB &= ~_BV(5);\n  z = a & ~mask;\n  f(~y);\n  if (~y) { g(); }\n  w = ~y + ~z;";
    const body = proposalOf(build(sketchOf("", loop))).loop.body;
    const code = JSON.stringify(body);
    for (const part of ["x = ~y;", "PORTB &= ~_BV(5);", "z = a & ~mask;", "f(~y);", "w = ~y + ~z;"]) expect(code).toContain(part);
    expect(code).not.toContain("!");
  });

  it("parses the ~ of a call argument as an expression, not as a declaration", () => {
    const [doc] = readUmlSources({ question: "q", code: sketchOf("", "  f(~y);"), entryFile: "main.ino", board: "uno", headers: {} })!;
    expect(nodesNamed(doc, "Declaration")).toHaveLength(0);
    expect(nodesNamed(doc, "UnaryExpression")).toHaveLength(1);
  });

  it("leaves real destructors, scoped and as member calls, as destructors", () => {
    const code = "class A {\n  ~A();\n};\nA::~A() {}\nvoid setup() {\n  a.~A();\n}\nvoid loop() {}";
    const [doc] = readUmlSources({ question: "q", code, entryFile: "main.ino", board: "uno", headers: {} })!;
    expect(nodesNamed(doc, "DestructorName")).toHaveLength(3);
  });

  it("lists and draws functions that return a pointer or a reference", () => {
    const code = sketchOf("", "", 'const char *phaseName() {\n  return "red";\n}\nint &counter() {\n  return n;\n}\nchar **table() {\n  return 0;\n}\n');
    const result = build(code);
    expect(result.targets.map(({ label }) => label)).toEqual(["setup() / loop()", "phaseName()", "counter()", "table()"]);
    expect(build(code, fnTarget(1, "main.ino", "phaseName")).ok).toBe(true);
    expect(build(code, fnTarget(4, "main.ino", "counter")).ok).toBe(true);
  });
});
