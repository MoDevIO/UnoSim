import { describe, expect, it } from "vitest";
import { CodeParser } from "../../shared/code-parser";
import { analyzeStaticIO } from "../../shared/io-registry-parser";
import { blankCommentsAndLiterals, stripComments } from "../../shared/parser-patterns";
import { expectLinearGrowth } from "../helpers/linear-cost";
import { DefaultSketchFactExtractor } from "../../server/services/tutor/curriculum/sketch-facts";

/**
 * The parsers read source text of up to 128 KiB with regular expressions in the one server process. A pattern
 * that rescans the rest of the text for every start (an unclosed `[^)]*`, `[^}]+`, `\s*` beside `\s*`) turns a
 * crooked text into seconds of a blocked server (OPEN_POINTS PARSER-COST). This test feeds every analysis the
 * pieces of the language, repeated up to the limit, and requires each to finish in a time a linear scan keeps
 * by a wide margin (milliseconds locally) and a quadratic one misses (1 to 10 s at the time of writing).
 *
 * A wall-clock limit alone depends on the load of the machine (coverage, parallel test runs). So the limit is
 * only a pre-filter: an input over it is measured again for growth, and only a cost that more than triples when
 * the text doubles fails the test.
 */
const LIMIT_CHARS = 128 * 1024;
const TIME_LIMIT_MS = 1_000;

const codeParser = new CodeParser();
const sketchFacts = new DefaultSketchFactExtractor();
const analyses: Array<[string, (code: string) => unknown]> = [
  ["stripComments", stripComments],
  ["blankCommentsAndLiterals", blankCommentsAndLiterals],
  // Both checks read the facts of one static analysis; running it once per check would only repeat its cost.
  ["static I/O and the checks on its facts", (code) => {
    const analysis = analyzeStaticIO(code);
    codeParser.parseHardwareCompatibility(code, analysis);
    codeParser.parsePinConflicts(code, analysis);
  }],
  ["serial configuration", (code) => codeParser.parseSerialConfiguration(code)],
  ["structure", (code) => codeParser.parseStructure(code)],
  ["performance", (code) => codeParser.parsePerformance(code)],
  ["sketch facts", (code) => sketchFacts.extract(code)],
];

const pieces = [
  "int a[", "int a[]={", "(", "{", "[", '"', "'", 'R"x(', "/*", "//", "#define A ", "#define A(", "#include <",
  "for(int i=0;", "for(", "while(", "if(", "pinMode(", "pinMode(1,", "digitalWrite(", "digitalWrite(A,", "analogRead(",
  "Serial.begin(", "void setup(", "void setup(){", "void loop(", "void ", "int ", "delay(", "\\\n", " ", "a", "1", ",", ";",
  "}", ")", "=", "case ", "switch(", "x[", "\n", "const int p=", "int p=", "#define P ", "String ", "template<",
];
const heads = ["int a[", "int a[]=", "for(", "void setup(", "void f(){", "pinMode(", "digitalWrite(13,", "int a[1] = {"];
const runs = [" ", "\t", "\n", "a", "1", ",", " a"];

const repeated = (piece: string) => piece.repeat(Math.ceil(LIMIT_CHARS / piece.length)).slice(0, LIMIT_CHARS);
/** The first `size` characters of a crooked input: the same pattern at a smaller size. */
const crookedText = (label: string, size: number): string => {
  const entry = crooked.find(([name]) => name === label);
  if (!entry) throw new Error(`unknown input: ${label}`);
  return entry[1].slice(0, size);
};
const crooked: Array<[string, string]> = [
  ...pieces.map((piece): [string, string] => [`${JSON.stringify(piece)} repeated`, repeated(piece)]),
  ...heads.flatMap((head) => runs.map((run): [string, string] => [`${JSON.stringify(head)} then ${JSON.stringify(run)} run`, (head + run.repeat(LIMIT_CHARS)).slice(0, LIMIT_CHARS)])),
  ...heads.flatMap((head) => runs.map((run): [string, string] => [`${JSON.stringify(head + run.repeat(40))} repeated`, repeated(head + run.repeat(40))])),
];

describe("parser cost on crooked text of the size a request may carry", () => {
  it.each(analyses)("%s stays linear", (_name, analyze) => {
    const slow: string[] = [];
    for (const [label, code] of crooked) {
      const started = performance.now();
      analyze(code);
      const elapsed = performance.now() - started;
      if (elapsed < TIME_LIMIT_MS) continue;
      // Over the limit: a loaded machine or a quadratic pattern. Only growth tells them apart.
      try {
        expectLinearGrowth(analyze, (size: number) => crookedText(label, size), LIMIT_CHARS / 4);
      } catch (error) {
        slow.push(`${label}: ${Math.round(elapsed)} ms, ${error instanceof Error ? error.message : String(error)}`);
      }
    }

    expect(slow).toEqual([]);
  }, 120_000);
});

describe("the linear forms find what the unbounded patterns found", () => {
  const sketch = [
    "int pins [ 2 ] = {3, 4};",
    "int  q[]={5};",
    "",
    "void setup(){",
    "  pinMode(pins[1], OUTPUT);",
    "",
    "  digitalWrite(q[0], HIGH);",
    "}",
    "int f(int n){ if(n>0){ return f(n-1);} return 0; }",
    "void loop(){ for(int i=0;;i++){} }",
  ].join("\n");

  it("resolves arrays with spaces in the head and numbers the calls by line", () => {
    const calls = analyzeStaticIO(sketch).pins.flatMap((pin) => pin.calls.map((call) => [call.op, call.pinId, call.line]));

    expect(calls).toEqual([["pinMode", 4, 5], ["digitalWrite", 5, 7]]);
  });

  it("finds a recursive function through its balanced body", () => {
    const messages = codeParser.parsePerformance(sketch).map((message) => [message.message.slice(0, 35), message.line]);

    expect(messages).toEqual([["for loop without exit condition det", 10], ["Recursive function 'f' detected. De", 9]]);
  });

  it("flags setup() and loop() with parameters", () => {
    const messages = codeParser.parseStructure("void setup (int x) {}\nvoid loop( ){}").map((message) => message.message);

    expect(messages).toEqual(["setup() has parameters, but Arduino setup() should have no parameters."]);
  });
});
