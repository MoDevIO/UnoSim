import { describe, expect, it } from "vitest";
import { ARDUINO_RUNTIME_OVERRIDE, readUmlSources } from "../../../../../server/services/tutor/uml/source";
import { callbackValueReference, diagramCounts } from "../../../../../server/services/tutor/uml/validate";
import { arduinoCycle, context } from "./contract-fixtures";
import type { UmlDiagramProposal } from "../../../../../shared/tutor-uml";

const firstDoc = (code: string) => readUmlSources(context(code))![0];

describe("Arduino runtime rules", () => {
  it.each(["main", "init", "yield", "serialEvent", "serialEvent1", "serialEventRun"])("flags %s as an override", (name) => {
    expect(ARDUINO_RUNTIME_OVERRIDE.test(name)).toBe(true);
  });

  it.each(["mainLoop", "initPins", "setup", "loop"])("does not flag %s", (name) => {
    expect(ARDUINO_RUNTIME_OVERRIDE.test(name)).toBe(false);
  });

  it("finds no value reference in definitions and calls", () => {
    expect(callbackValueReference(firstDoc("void setup() {}\nvoid loop() { go(); }"))).toBeUndefined();
  });

  it.each(["auto f = loop;", "void g() { attachInterrupt(0, loop, RISING); }"])("finds the value reference in %s", (code) => {
    const node = callbackValueReference(firstDoc(`void loop() {}\n${code}`));
    expect(node?.name).toBe("Identifier");
    expect(node?.from).toBeGreaterThan("void loop() {}".length);
  });

  it("counts the elements of the Arduino cycle", () => {
    expect(diagramCounts(arduinoCycle as UmlDiagramProposal)).toEqual({ nodes: 7, edges: 7, members: 0 });
  });
});
