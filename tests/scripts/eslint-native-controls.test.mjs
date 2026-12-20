// Tests for the ESLint rule that keeps native controls out of feature code
// (docs/adr/0011-ui-components-own-appearance-and-state.md, rule 5).
import { after, describe, it } from "node:test";
import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import assert from "node:assert/strict";
import rule from "../../scripts/eslint-rules/ui-native-controls.mjs";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

const tester = new RuleTester({
  languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
});
const error = (name) => ({ messageId: "native", data: { name } });

tester.run("ui-native-controls", rule, {
  valid: [
    { code: "<div className='p-2'><span>x</span></div>;" },
    { code: "<Button>ok</Button>;" },
    { code: "<Select><option>a</option></Select>;" },
    { code: '<input type="hidden" name="a" />;' },
    { code: '<input type="file" className="hidden" />;' },
    { code: '<input type="file" className="sr-only" />;' },
    { code: "<label><Input /></label>;" },
  ],
  invalid: [
    { code: "<button>x</button>;", errors: [error("button")] },
    { code: "<select><option>a</option></select>;", errors: [error("select")] },
    { code: "<textarea />;", errors: [error("textarea")] },
    { code: "<summary>s</summary>;", errors: [error("summary")] },
    { code: '<input type="range" />;', errors: [error("input")] },
    { code: '<input type="file" className="w-full" />;', errors: [error("input")] },
    { code: "<input />;", errors: [error("input")] },
  ],
});

describe("ui-native-controls rule meta", () => {
  it("reports one fixed message that names the element", () => {
    assert.match(rule.meta.messages.native, /<\{\{name\}\}>/);
    assert.equal(rule.meta.type, "problem");
  });
});
