// ESLint rule: no raw Tailwind palette colors in feature code. Colors come from the role tokens in
// client/src/index.css (docs/adr/0011-ui-components-own-appearance-and-state.md, rule 6;
// client/src/STYLE_GUIDE.md, section 2). Every string is checked, not only className, because class
// names also live in helpers and lookup tables.
import { splitClass } from "./tailwind-class.mjs";

const PALETTE = [
  "slate", "gray", "zinc", "neutral", "stone", "red", "orange", "amber", "yellow", "lime", "green",
  "emerald", "teal", "cyan", "sky", "blue", "indigo", "violet", "purple", "fuchsia", "pink", "rose",
];
const COLOR_UTILITY =
  "(?:text|bg|border(?:-[xytblrse])?|ring|ring-offset|inset-ring|outline|fill|stroke|divide|from|via|to|shadow|inset-shadow|drop-shadow|placeholder|decoration|accent|caret)";
const RAW_COLOR = new RegExp(String.raw`^${COLOR_UTILITY}-(?:white|black|(?:${PALETTE.join("|")})-\d{2,3})(?:/\S+)?$`);

/** True for a class that colors with a Tailwind palette value (`text-blue-400`, `hover:bg-white/10`). */
export function isRawColor(cls) {
  return RAW_COLOR.test(splitClass(cls).utility);
}

function check(context, node, text) {
  const raw = [...new Set(text.split(/\s+/).filter((cls) => cls && isRawColor(cls)))];
  if (raw.length === 0) return;
  context.report({ node, messageId: "raw", data: { classes: raw.join(", ") } });
}

export default {
  meta: {
    type: "problem",
    docs: { description: "Colors come from role tokens, not from the Tailwind palette (ADR 0011)" },
    schema: [],
    messages: {
      raw: "Raw palette color {{classes}}. Use a role token from client/src/index.css (STYLE_GUIDE section 2, ADR 0011 rule 6).",
    },
  },
  create(context) {
    return {
      Literal(node) {
        if (typeof node.value === "string") check(context, node, node.value);
      },
      TemplateElement(node) {
        check(context, node, node.value.cooked ?? "");
      },
    };
  },
};
