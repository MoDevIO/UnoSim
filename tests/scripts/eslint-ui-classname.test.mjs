// Tests for the ESLint rule that keeps className on @/components/ui/* components to layout
// classes (docs/adr/0011-ui-components-own-appearance-and-state.md).
import { after, describe, it } from "node:test";
import { RuleTester } from "eslint";
import tsParser from "@typescript-eslint/parser";
import rule, { classifyClass } from "../../scripts/eslint-rules/ui-classname-layout-only.mjs";
import assert from "node:assert/strict";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;
RuleTester.afterAll = after;

const tester = new RuleTester({
  languageOptions: {
    parser: tsParser,
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

const BUTTON = 'import { Button } from "@/components/ui/button";\n';
const error = (classes) => ({ messageId: "notLayout", data: { name: "Button", classes } });

tester.run("ui-classname-layout-only", rule, {
  valid: [
    { code: `${BUTTON}<Button className="mt-2 w-full flex items-center gap-2 px-4 text-left text-ui-sm" />;` },
    { code: `${BUTTON}<Button className="md:w-auto border-0 border-b min-h-[var(--ui-button-height)] text-[10px]" />;` },
    { code: `${BUTTON}<Button variant="navToggle" aria-pressed={true} />;` },
    { code: 'import { Thing } from "@/components/features/thing";\n<Thing className="bg-primary hover:bg-red-500" />;' },
    { code: `${BUTTON}<div className="bg-muted hover:text-foreground" />;` },
    { code: `${BUTTON}const LAYOUT = "w-full px-2";\n<Button className={LAYOUT} />;` },
  ],
  invalid: [
    { code: `${BUTTON}<Button className="hover:bg-primary" />;`, errors: [error("hover:bg-primary (state selector)")] },
    { code: `${BUTTON}<Button className="focus-visible:ring-0" />;`, errors: [error("focus-visible:ring-0 (state selector)")] },
    { code: `${BUTTON}<Button className="data-[state=inactive]:hidden" />;`, errors: [error("data-[state=inactive]:hidden (state selector)")] },
    { code: `${BUTTON}<Button className="group-hover:opacity-100" />;`, errors: [error("group-hover:opacity-100 (state selector)")] },
    { code: `${BUTTON}<Button className="[&_svg]:h-5!" />;`, errors: [error("[&_svg]:h-5! (state selector)")] },
    { code: `${BUTTON}<Button className="text-muted-foreground" />;`, errors: [error("text-muted-foreground (text color)")] },
    { code: `${BUTTON}<Button className="bg-transparent" />;`, errors: [error("bg-transparent (color or effect)")] },
    { code: `${BUTTON}<Button className="ring-2" />;`, errors: [error("ring-2 (color or effect)")] },
    { code: `${BUTTON}<Button className="border-border" />;`, errors: [error("border-border (border color)")] },
    { code: `${BUTTON}<Button className="opacity-0" />;`, errors: [error("opacity-0 (opacity)")] },
    {
      code: `${BUTTON}<Button className={cn("w-full", active ? "text-foreground" : "px-2")} />;`,
      errors: [error("text-foreground (text color)")],
    },
    {
      code: `${BUTTON}<Button className={clsx({ "bg-primary": active }, "px-2")} />;`,
      errors: [error("bg-primary (color or effect)")],
    },
    {
      code: `${BUTTON}<Button className={\`px-2 \${active && "shadow-md"}\`} />;`,
      errors: [error("shadow-md (color or effect)")],
    },
    {
      code: `${BUTTON}const ROW = "w-full border-border";\n<Button className={ROW} />;`,
      errors: [error("border-border (border color)")],
    },
    {
      code: 'import { Button as UiButton } from "@/components/ui/button";\n<UiButton className="hover:underline" />;',
      errors: [{ messageId: "notLayout", data: { name: "UiButton", classes: "hover:underline (state selector)" } }],
    },
  ],
});

describe("classifyClass", () => {
  it("accepts layout utilities, including responsive variants", () => {
    for (const cls of ["flex", "md:hidden", "-mt-1", "!h-6", "text-center", "text-ui-xs", "border-b", "border-x-0", "rounded-full"]) {
      assert.equal(classifyClass(cls), null, cls);
    }
  });
});
