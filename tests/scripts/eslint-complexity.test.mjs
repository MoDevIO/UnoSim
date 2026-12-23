// Tests that eslint.config.js limits the cyclomatic complexity of all production code to 20.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { describe, it } from "node:test";
import tsParser from "@typescript-eslint/parser";
import { ESLint, Linter } from "eslint";

const eslint = new ESLint();
const complexityRuleFor = async (file) => (await eslint.calculateConfigForFile(file)).rules.complexity;

/** A function with exactly `complexity` independent paths. */
function functionWith(complexity) {
  const branches = Array.from({ length: complexity - 1 }, (_, index) => `if (a === ${index}) return ${index};`);
  return `export function probe(a: number): number { ${branches.join(" ")} return -1; }`;
}

// Linter instead of ESLint.lintText: with type information the parser may read the file from disk instead of the text.
function findings(code, complexity) {
  return new Linter().verify(code, [{ files: ["**/*.ts"], languageOptions: { parser: tsParser }, rules: { complexity } }], "probe.ts");
}

describe("complexity limit", () => {
  for (const file of [
    "client/src/app.tsx",
    "server/config.ts",
    "shared/zod.ts",
    "tools/tutor-evaluation/quality-verdict.ts",
    "scripts/calibrate-capacity.ts",
    "packages/avr-emulator/src/index.ts",
  ]) {
    it(`allows 20 and rejects 21 in ${file}`, async () => {
      assert.ok(existsSync(file));
      const rule = await complexityRuleFor(file);
      assert.deepEqual(findings(functionWith(20), rule), []);
      const rejected = findings(functionWith(21), rule);
      assert.deepEqual(rejected.map(({ ruleId, severity }) => ({ ruleId, severity })), [{ ruleId: "complexity", severity: 2 }]);
    });
  }

  it("does not apply to tests", async () => {
    assert.equal(await complexityRuleFor("tests/server/config.test.ts"), undefined);
  });
});
