import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Every configuration variable the server reads must appear, in code formatting, in the operator guide.
// Test switches are not operator settings and are listed here on purpose.
const TEST_ONLY_SWITCHES = new Set([
  "CAPACITY_TEST_RUN_ID", // capacity measurements, NODE_ENV=test only
  "ENABLE_TEST_ENDPOINTS", // destructive test-isolation endpoints, NODE_ENV=test only
]);

const SOURCES = ["server/config.ts", "server/runtime-settings.ts"];

/** The names a source reads: `envInt("NAME"`, `int("NAME"` and friends (also across a line break), and `process.env.NAME`. */
export function variableNames(source) {
  const names = new Set();
  for (const match of source.matchAll(/\b(?:env[A-Za-z]*|int|bool|str|float)\(\s*"([A-Z][A-Z0-9_]{2,})"/g)) names.add(match[1]);
  for (const match of source.matchAll(/process\.env\.([A-Z][A-Z0-9_]+)/g)) names.add(match[1]);
  return names;
}

/** The names of a `const <name> = [ "A", "B" ] as const;` list. */
function listedNames(source, listName) {
  const block = new RegExp(`const ${listName} = \\[([^\\]]*)\\]`).exec(source)?.[1] ?? "";
  return new Set([...block.matchAll(/"([A-Z][A-Z0-9_]+)"/g)].map((match) => match[1]));
}

test("the operator guide documents every configuration variable", async () => {
  const sources = await Promise.all(SOURCES.map((file) => readFile(file, "utf8")));
  const names = new Set(sources.flatMap((source) => [...variableNames(source)]));
  const config = sources[0];
  for (const ignored of [...listedNames(config, "removedRuntimeVariables"), ...listedNames(config, "obsoleteTutorCurriculumVariables"), ...TEST_ONLY_SWITCHES]) {
    names.delete(ignored);
  }
  assert.ok(names.size > 60, `expected to find the configuration variables, found ${names.size}`);

  const guide = await readFile("docs/INSTALL_SERVER.md", "utf8");
  const missing = [...names].filter((name) => !guide.includes(`\`${name}\``)).sort();
  assert.deepEqual(missing, [], `docs/INSTALL_SERVER.md does not document: ${missing.join(", ")}`);
});

test("the name extraction handles calls split over several lines", () => {
  const found = variableNames('x: envInt(\n  "A_B_C",\n  5,\n), y: int("D_E_F", 1, 2, 3), z: process.env.G_H_I');
  assert.deepEqual([...found].sort(), ["A_B_C", "D_E_F", "G_H_I"]);
});
