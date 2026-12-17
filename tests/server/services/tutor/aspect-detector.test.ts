import { expectFastOrLinear } from "../../../helpers/linear-cost";
import { describe, expect, it } from "vitest";
import { ASPECT_IDS, detectAspects, type AspectId } from "../../../../server/services/tutor/curriculum/aspect-detector";
import { SITE_COMPLEXITY, TEMPERATURE_CONTROLLER } from "./support/aspect-fixtures";

const EMPTY = "void setup() {}\nvoid loop() {}\n";

/** Each aspect with a sketch that shows it and one that does not. */
const CASES: Readonly<Record<AspectId, { readonly positive: string; readonly negative: string }>> = {
  variables: { positive: "const int ledPin = 13;\nvoid setup() {}\nvoid loop() {}", negative: EMPTY },
  expressions: { positive: "void setup() {}\nvoid loop() { float v = analogRead(A0) * 5.0 / 1023.0; }", negative: "void setup() {}\nvoid loop() { int v = 3; }" },
  branching: { positive: "void setup() {}\nvoid loop() { if (digitalRead(2) == LOW) { digitalWrite(13, HIGH); } }", negative: EMPTY },
  loops: { positive: "void setup() { for (int i = 0; i < 3; i++) { digitalWrite(13, HIGH); } }\nvoid loop() {}", negative: EMPTY },
  functions: { positive: "int twice(int value) { return value * 2; }\nvoid setup() {}\nvoid loop() { twice(2); }", negative: EMPTY },
  arrays: { positive: "int values[3] = {1, 2, 3};\nvoid setup() {}\nvoid loop() {}", negative: "int value = 1;\nvoid setup() {}\nvoid loop() {}" },
  scope: { positive: "void setup() {}\nvoid loop() { static int count = 0; count++; }", negative: "void setup() {}\nvoid loop() { int count = 0; count++; }" },
  serial: { positive: "void setup() { Serial.begin(9600); }\nvoid loop() { Serial.println(1); }", negative: EMPTY },
  pins: { positive: "void setup() { pinMode(13, OUTPUT); }\nvoid loop() {}", negative: EMPTY },
  timing: { positive: "void setup() {}\nvoid loop() { delay(100); }", negative: EMPTY },
  "program-flow": { positive: EMPTY, negative: "int value = 1;" },
  diagrams: { positive: "void setup() {}\nvoid loop() { while (digitalRead(2) == LOW) { delay(1); } }", negative: "void setup() {}\nvoid loop() { do { delay(1); } while (digitalRead(2) == LOW); }" },
};

function ids(code: string): AspectId[] {
  return detectAspects(code).map(({ id }) => id);
}

describe("aspect detector", () => {
  it.each(ASPECT_IDS)("finds %s in a sketch that shows it and not in one that does not", (aspect) => {
    expect(ids(CASES[aspect].positive)).toContain(aspect);
    expect(ids(CASES[aspect].negative)).not.toContain(aspect);
  });

  it("orders the aspects by weight, and the temperature controller is about branching first", () => {
    const aspects = detectAspects(TEMPERATURE_CONTROLLER);
    expect(aspects[0]?.id).toBe("branching");
    expect(aspects.map(({ weight }) => weight)).toEqual([...aspects.map(({ weight }) => weight)].sort((left, right) => right - left));
  });

  it("describes a branch chain as one site with its condition, names and features", () => {
    const branching = detectAspects(TEMPERATURE_CONTROLLER).find(({ id }) => id === "branching");
    const chain = branching?.sites.find(({ has }) => has.includes("else-if"));
    expect(branching?.sites).toHaveLength(2);
    expect(chain).toMatchObject({ function: "loop", code: "(temperature < TEMP_MIN)", names: ["temperature", "TEMP_MIN"] });
    expect(chain?.has).toEqual(expect.arrayContaining(["condition", "variable", "else-if", "else-branch"]));
    expect(branching?.sites.some(({ has }) => has.includes("early-return"))).toBe(true);
  });

  it("rates each site by the cyclomatic complexity of its statement", () => {
    const complexity = (code: string, aspect: AspectId) => detectAspects(code).find(({ id }) => id === aspect)?.sites.map((site) => site.complexity);
    expect(complexity(SITE_COMPLEXITY, "branching")).toEqual([2, 6, 2, 3]);
    expect(complexity("void setup() {}\nvoid loop() { for (int i = 0; i < 3; i++) { if (i == 1 || i == 2) { delay(1); } } }", "loops")).toEqual([4]);
    expect(complexity("void setup() {}\nvoid loop() { switch (digitalRead(2)) { case 0: break; case 1: break; default: break; } }", "branching")).toEqual([3]);
    expect(complexity("void setup() {}\nvoid loop() { int v = digitalRead(2) ? 1 : 0; delay(v); }", "variables")).toEqual([2]);
    expect(complexity("const int ledPin = 13;\nvoid setup() {}\nvoid loop() {}", "variables")).toEqual([1]);
  });

  it("rates a single declaration or call by what surrounds it", () => {
    const complexity = (code: string, aspect: AspectId) => detectAspects(code).find(({ id }) => id === aspect)?.sites.map((site) => site.complexity);
    const sketch = [
      "const int led = 13;", "int count = 0;", "int shown = 0;",
      "void setup() { pinMode(led, OUTPUT); Serial.begin(9600); }",
      "void loop() { count++; delay(100); if (digitalRead(2) == LOW) { digitalWrite(led, HIGH); Serial.println(count); delay(10); } }",
    ].join("\n");
    // A constant and a variable nobody changes are the plainest; one that changes during the run is harder.
    expect(complexity(sketch, "variables")).toEqual([1, 2, 1]);
    // A call in setup() stands in no decision; the one that is tested and the one in the branch stand in one.
    expect(complexity(sketch, "pins")).toEqual([1, 2, 2]);
    expect(complexity(sketch, "serial")).toEqual([1, 2]);
    expect(complexity(sketch, "timing")).toEqual([1, 2]);
    // Statements with a decision of their own are rated by it alone, wherever they stand.
    expect(complexity("void setup() {}\nvoid loop() { while (digitalRead(2)) { if (digitalRead(3)) { delay(1); } } }", "branching")).toEqual([2]);
  });

  it("marks a variable the sketch changes after its declaration as state", () => {
    const sketch = "const int led = 13;\nint count = 0;\nint shown = 0;\nvoid setup() {}\nvoid loop() { count++; shown; int local = 1; local = 2; }";
    const has = (name: string) => detectAspects(sketch).find(({ id }) => id === "variables")?.sites.find(({ names }) => names[0] === name)?.has ?? [];
    expect(has("count")).toContain("state");
    expect(has("local")).toContain("state");
    expect(has("shown")).not.toContain("state");
    expect(has("led")).not.toContain("state");
  });

  it("tells a fixed wait from a clock reading", () => {
    const has = (call: string) => detectAspects(`void setup() {}\nvoid loop() { ${call}; }`).find(({ id }) => id === "timing")?.sites[0]?.has;
    expect(has("delay(100)")).toEqual(["duration"]);
    expect(has("delayMicroseconds(5)")).toEqual(["duration"]);
    expect(has("unsigned long now = millis()")).toEqual(["interval"]);
  });

  it("gives a site an id that survives a shifted line", () => {
    const shifted = `// a new first line\n${TEMPERATURE_CONTROLLER}`;
    const siteIds = (code: string) => detectAspects(code).flatMap(({ sites }) => sites.map(({ id }) => id));
    expect(siteIds(shifted)).toEqual(siteIds(TEMPERATURE_CONTROLLER));
    expect(detectAspects(shifted)[0]?.sites[0]?.line).toBe((detectAspects(TEMPERATURE_CONTROLLER)[0]?.sites[0]?.line ?? 0) + 1);
  });

  it("tells sites with the same code apart", () => {
    const code = "void setup() {}\nvoid loop() { delay(10); delay(10); }";
    const timing = detectAspects(code).find(({ id }) => id === "timing");
    expect(new Set(timing?.sites.map(({ id }) => id)).size).toBe(2);
  });

  it("keeps pinMode apart from reading and writing a pin", () => {
    const code = "void setup() { pinMode(2, INPUT_PULLUP); }\nvoid loop() { digitalWrite(8, digitalRead(2)); }";
    const pins = detectAspects(code).find(({ id }) => id === "pins");
    expect(pins?.sites.map(({ has }) => has)).toEqual([["pin", "mode"], ["output", "pin"], ["input", "pin"]]);
  });

  it("keeps Serial.begin apart from the calls that put something on the monitor", () => {
    const code = "void setup() { Serial.begin(9600); }\nvoid loop() { int v = 1; Serial.print(\"v\"); Serial.println(v); }";
    const serial = detectAspects(code).find(({ id }) => id === "serial");
    expect(serial?.sites.map(({ has }) => has)).toEqual([["mode"], ["output"], ["output-value", "output"]]);
  });

  it("finds a global written in loop() as the state of the program", () => {
    const code = "int count = 0;\nvoid setup() {}\nvoid loop() { count++; }";
    const flow = detectAspects(code).find(({ id }) => id === "program-flow");
    expect(flow?.sites.find((site) => site.function === "loop")).toMatchObject({ code: "loop()", names: ["count", "loop"], has: ["state", "repeated"] });
    expect(flow?.sites.find((site) => site.function === "setup")).toMatchObject({ code: "setup()", names: ["setup"], has: [] });
  });

  it("names functions that return a pointer or a reference and keeps the * or & in their code", () => {
    const code = [
      "const char *phaseName(int phase) { return phase == 0 ? \"red\" : \"green\"; }",
      "int &slot(int index) { static int slots[2]; return slots[index]; }",
      "void *nothing() { return 0; }",
      "void setup() { Serial.begin(9600); }",
      "void loop() { Serial.println(phaseName(slot(0))); }",
    ].join("\n");
    const functions = detectAspects(code).find(({ id }) => id === "functions");
    expect(functions?.sites.map(({ function: name, code: text, has }) => ({ name, text, has }))).toEqual([
      { name: "phaseName", text: "char *phaseName(int phase)", has: ["parameter", "return-value", "call"] },
      { name: "slot", text: "int &slot(int index)", has: ["parameter", "return-value", "call"] },
      { name: "nothing", text: "void *nothing()", has: ["return-value"] },
    ]);
    const serial = detectAspects(code).find(({ id }) => id === "serial");
    expect(serial?.sites.find(({ code: text }) => text.startsWith("Serial.println"))?.function).toBe("loop");
    expect(detectAspects(code).find(({ id }) => id === "scope")?.sites[0]?.function).toBe("slot");
  });

  it("yields nothing for text that is no sketch, and stays fast on a long one", () => {
    expect(detectAspects("")).toEqual([]);
    const sketchOf = (lines: number) => `void setup() {}\nvoid loop() {\n${"  if (digitalRead(2) == LOW) { digitalWrite(13, HIGH); }\n".repeat(lines)}}`;
    expect(detectAspects(sketchOf(2000))[0]?.id).toBe("branching");
    // The limit is a pre-filter; over it (a loaded machine), only growth with the size decides.
    expectFastOrLinear((code: string) => detectAspects(code), sketchOf, 1000, 2000);
  });
});
