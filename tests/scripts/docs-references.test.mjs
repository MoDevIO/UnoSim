import assert from "node:assert/strict";
import { test } from "node:test";
import { findReferenceProblems, headingSlug } from "../../scripts/docs-references.mjs";

function check(files) {
  return findReferenceProblems(Object.keys(files), (path) => files[path]);
}

test("a code span naming a file that does not exist is reported", () => {
  const problems = check({ "docs/A.md": "See `server/gone.ts` and `server/here.ts`.", "server/here.ts": "" });
  assert.deepEqual(problems, ["docs/A.md:1 -> `server/gone.ts` (file not found)"]);
});

test("a bare file name resolves by directory, docs, ssot or any tracked file name", () => {
  const files = { "docs/A.md": "`B.md` `C.md` `d.ts`", "docs/B.md": "", "ssot/C.md": "", "server/d.ts": "" };
  assert.deepEqual(check(files), []);
});

test("a line suffix and a directory path are not part of the file name", () => {
  const files = { "docs/A.md": "`server/here.ts:12` `server/sub/here.ts`", "server/here.ts": "", "server/sub/here.ts": "" };
  assert.deepEqual(check(files), []);
});

test("fenced code, globs, placeholders, URLs and listed outputs are not references", () => {
  const text = ["```", "`src/example.css`", "```", "`tests/*.test.ts` `<name>.md` `https://x.org/a.md` `report.md` `dist/index.html`"].join("\n");
  assert.deepEqual(check({ "docs/A.md": text }), []);
});

test("an exemption limited to one document does not cover another", () => {
  const files = { "assets/boards/README.md": "`arduino_nano.svg`", "docs/A.md": "`arduino_nano.svg`" };
  assert.deepEqual(check(files), ["docs/A.md:1 -> `arduino_nano.svg` (file not found)"]);
});

test("historical documents are not checked", () => {
  assert.deepEqual(check({ "docs/archive/old.md": "`gone.ts`", "CHANGELOG.md": "`gone.ts`" }), []);
});

test("a link to a missing heading is reported, a link to an existing one is not", () => {
  const files = {
    "docs/A.md": "[ok](B.md#zweiter-abschnitt) [bad](B.md#gone) [self](#top-1)",
    "docs/B.md": "# B\n\n## Zweiter Abschnitt\n",
  };
  assert.deepEqual(check(files), ["docs/A.md -> B.md#gone (heading not found)", "docs/A.md -> #top-1 (heading not found)"]);
});

test("a line link past the end of the file is reported", () => {
  const files = { "docs/A.md": "[ok](../s.ts#L2-L3) [bad](../s.ts#L4)", "s.ts": "a\nb\nc" };
  assert.deepEqual(check(files), ["docs/A.md -> ../s.ts#L4 (file has 3 lines)"]);
});

test("headings become GitHub anchors", () => {
  assert.equal(headingSlug("3.10 Antwortversuche, Klärung & Skip"), "310-antwortversuche-klärung--skip");
  assert.equal(headingSlug("`foo_bar` (Test)"), "foo_bar-test");
});
