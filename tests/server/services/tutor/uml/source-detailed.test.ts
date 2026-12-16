import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readUmlSources, readUmlSourcesDetailed } from "../../../../../server/services/tutor/uml/source";
import { context } from "./contract-fixtures";
import type { UmlCodeContext } from "../../../../../shared/tutor-uml";

const withHeaders = (code: string, headers: Record<string, string>): UmlCodeContext => ({
  ...context(code),
  headers,
});

describe("readUmlSourcesDetailed", () => {
  it("returns the same files as readUmlSources for a valid sketch", () => {
    const ctx = withHeaders("void setup() {}\nvoid loop() {}", { "a.h": "int a();" });
    const read = readUmlSourcesDetailed(ctx);
    expect("docs" in read).toBe(true);
    if ("docs" in read) expect(read.docs.map((d) => d.file)).toEqual(readUmlSources(ctx)!.map((d) => d.file));
  });

  it("names the file and line of a syntax error", () => {
    expect(readUmlSourcesDetailed(context("void setup() { int x = ; }"))).toEqual({
      problem: { reason: "syntax", file: "main.ino", line: 1 },
    });
  });

  it("names the header that contains the syntax error", () => {
    const read = readUmlSourcesDetailed(withHeaders("void setup() {}", { "a.h": "int a();\n\nvoid f() { int = ; }" }));
    expect(read).toEqual({ problem: { reason: "syntax", file: "a.h", line: 3 } });
  });

  it("names the line of a preprocessor directive", () => {
    expect(readUmlSourcesDetailed(context("void setup() {}\n#define LED 13\n"))).toEqual({
      problem: { reason: "preprocessor", file: "main.ino", line: 2 },
    });
  });

  it("rejects library includes and accepts quoted includes of sent headers only", () => {
    expect(readUmlSourcesDetailed(context("#include <Servo.h>\nvoid setup() {}"))).toMatchObject({
      problem: { reason: "preprocessor", line: 1 },
    });
    expect("docs" in readUmlSourcesDetailed(withHeaders('#include "a.h"\nvoid setup() {}', { "a.h": "int a();" }))).toBe(true);
    expect(readUmlSourcesDetailed(context('#include "a.h"\nvoid setup() {}'))).toMatchObject({
      problem: { reason: "preprocessor" },
    });
  });

  it("accepts include guards and pragma once in headers, not pragma once in the main file", () => {
    const guard = "#ifndef A_H\n#define A_H\nint a();\n#endif\n";
    expect("docs" in readUmlSourcesDetailed(withHeaders("void setup() {}", { "a.h": guard }))).toBe(true);
    expect("docs" in readUmlSourcesDetailed(withHeaders("void setup() {}", { "a.h": "#pragma once\nint a();" }))).toBe(true);
    expect(readUmlSourcesDetailed(context("#pragma once\nvoid setup() {}"))).toMatchObject({
      problem: { reason: "preprocessor" },
    });
  });

  it("reports null for an invalid context while the wrapper stays null", () => {
    const empty = context("void setup() {}", "  ");
    expect(readUmlSourcesDetailed(empty)).toEqual({ problem: null });
    expect(readUmlSources(empty)).toBeNull();
    const collision = withHeaders("void setup() {}", { "main.ino": "int a();" });
    expect(readUmlSourcesDetailed(collision)).toEqual({ problem: null });
  });

  it("agrees with readUmlSources on every bundled example", () => {
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((name) => {
        const path = join(dir, name);
        return statSync(path).isDirectory() ? walk(path) : path.endsWith(".ino") ? [path] : [];
      });
    for (const path of walk("public/examples")) {
      const ctx = context(readFileSync(path, "utf8"));
      expect(readUmlSources(ctx) === null, path).toBe("problem" in readUmlSourcesDetailed(ctx));
    }
  });
});
