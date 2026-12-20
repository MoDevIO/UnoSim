// Tests for the ESLint rule that keeps raw Tailwind palette colors out of feature code
// (docs/adr/0011-ui-components-own-appearance-and-state.md, rule 6).
import { after, describe, it } from "node:test";
import assert from "node:assert/strict";
import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import rule, { isRawColor } from "../../scripts/eslint-rules/no-raw-colors.mjs";
import { splitClass } from "../../scripts/eslint-rules/tailwind-class.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

const tester = new RuleTester({
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const error = (classes) => ({ messageId: "raw", data: { classes } });

tester.run("no-raw-colors", rule, {
  valid: [
    { code: '<div className="bg-background text-foreground border-border" />;' },
    { code: '<div className="text-data-blue bg-data-blue-surface/20 hover:bg-cockpit-ink/10" />;' },
    { code: '<div className="bg-transparent text-current border-transparent" />;' },
    { code: 'const label = "white text on a black board";' },
    { code: 'const sizes = "text-ui-xs w-white-space";' },
  ],
  invalid: [
    { code: '<div className="p-2 text-blue-400" />;', errors: [error("text-blue-400")] },
    { code: '<div className="hover:bg-white/10 bg-black/95" />;', errors: [error("hover:bg-white/10, bg-black/95")] },
    { code: 'const SENDER = { server: "bg-blue-600/20 text-blue-400" };', errors: [error("bg-blue-600/20, text-blue-400")] },
    { code: 'const c = clsx("!bg-gray-500 hover:!bg-gray-500");', errors: [error("!bg-gray-500, hover:!bg-gray-500")] },
    { code: "const c = `px-2 ${a} border-x-orange-500/50`;", errors: [error("border-x-orange-500/50")] },
    { code: '<div className="ring-offset-rose-300 fill-white stroke-black" />;', errors: [error("ring-offset-rose-300, fill-white, stroke-black")] },
  ],
});

describe("raw color classification", () => {
  it("splits variants from the utility and drops the important and negative marks", () => {
    assert.deepEqual(splitClass("md:hover:!bg-gray-500"), { variants: ["md", "hover"], utility: "bg-gray-500" });
    assert.deepEqual(splitClass("-mt-2"), { variants: [], utility: "mt-2" });
  });

  it("flags palette values only, not role tokens or keywords", () => {
    assert.equal(isRawColor("text-white/50"), true);
    assert.equal(isRawColor("divide-slate-800"), true);
    assert.equal(isRawColor("text-panel-title"), false);
    assert.equal(isRawColor("bg-inherit"), false);
    assert.equal(isRawColor("text-ui-sm"), false);
  });
});
