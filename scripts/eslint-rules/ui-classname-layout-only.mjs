// ESLint rule: className on a component from @/components/ui/* carries layout only.
// Colors, borders, rings, opacity and state selectors belong to the component itself
// (docs/adr/0011-ui-components-own-appearance-and-state.md).

const UI_IMPORT = /^@\/components\/ui\//;

// Variants that style a state of the element instead of its placement.
const STATE_VARIANT =
  /^(?:[a-z-]*hover|focus|focus-visible|focus-within|active|disabled|enabled|checked|open|visited|target|invalid|required|group(?:-[\w-]+)?|peer(?:-[\w-]+)?|data-\[.*\]|data-[\w-]+|aria-\[.*\]|aria-[\w-]+|\[.*\])$/;

// text-* utilities that set alignment, size, wrapping or the shared type scale, not a color.
const TEXT_LAYOUT =
  /^text-(?:left|center|right|justify|start|end|xs|sm|base|lg|\d?xl|ui-[\w-]+|ellipsis|clip|wrap|nowrap|balance|pretty|\[\d[^\]]*\]|\[length:[^\]]+\])$/;

const COLOR_OR_EFFECT =
  /^(?:bg|ring|outline|shadow|fill|stroke|decoration|accent|caret|from|to|via|divide|placeholder)(?:-|$)/;

// border-* utilities that set width, side or style, not a color.
const BORDER_COLOR =
  /^border-(?!(?:\d|\[\d|x|y|t|b|l|r|s|e|collapse|separate|none|solid|dashed|dotted|double|hidden|spacing)(?:-|$))/;

/** Returns why a single Tailwind class is not a layout class, or null. */
export function classifyClass(cls) {
  const parts = cls.split(":");
  const utility = parts.pop().replace(/^-?!|!$/g, "").replace(/^-/, "");
  if (parts.some((variant) => STATE_VARIANT.test(variant))) return "state selector";
  if (utility.startsWith("text-") && !TEXT_LAYOUT.test(utility)) return "text color";
  if (COLOR_OR_EFFECT.test(utility)) return "color or effect";
  if (BORDER_COLOR.test(utility)) return "border color";
  if (utility.startsWith("opacity-")) return "opacity";
  return null;
}

function resolveIdentifier(context, node, seen) {
  if (seen.has(node.name)) return null;
  seen.add(node.name);
  let scope = context.sourceCode.getScope(node);
  while (scope) {
    const variable = scope.set.get(node.name);
    if (variable) {
      const def = variable.defs[0];
      if (def?.type === "Variable" && def.parent.kind === "const") return def.node.init;
      return null;
    }
    scope = scope.upper;
  }
  return null;
}

function collectStrings(context, node, out, seen = new Set()) {
  if (!node) return;
  switch (node.type) {
    case "Literal":
      if (typeof node.value === "string") out.push(node.value);
      break;
    case "TemplateLiteral":
      for (const quasi of node.quasis) out.push(quasi.value.cooked ?? "");
      for (const expression of node.expressions) collectStrings(context, expression, out, seen);
      break;
    case "JSXExpressionContainer":
      collectStrings(context, node.expression, out, seen);
      break;
    case "ConditionalExpression":
      collectStrings(context, node.consequent, out, seen);
      collectStrings(context, node.alternate, out, seen);
      break;
    case "LogicalExpression":
      collectStrings(context, node.left, out, seen);
      collectStrings(context, node.right, out, seen);
      break;
    case "CallExpression":
      for (const argument of node.arguments) collectStrings(context, argument, out, seen);
      break;
    case "ArrayExpression":
      for (const element of node.elements) collectStrings(context, element, out, seen);
      break;
    case "ObjectExpression":
      for (const property of node.properties) {
        if (property.type !== "Property") continue;
        if (property.key.type === "Identifier" && !property.computed) out.push(property.key.name);
        else collectStrings(context, property.key, out, seen);
      }
      break;
    case "Identifier":
      collectStrings(context, resolveIdentifier(context, node, seen), out, seen);
      break;
    case "TSAsExpression":
    case "TSSatisfiesExpression":
    case "TSNonNullExpression":
      collectStrings(context, node.expression, out, seen);
      break;
    default:
      break;
  }
}

export default {
  meta: {
    type: "problem",
    docs: {
      description:
        "className on components from @/components/ui/* may carry layout classes only (ADR 0011)",
    },
    schema: [],
    messages: {
      notLayout:
        "<{{name}}> owns its appearance and states (ADR 0011). Move {{classes}} into a variant or prop of the component; className carries layout only.",
    },
  },
  create(context) {
    const uiComponents = new Set();
    return {
      ImportDeclaration(node) {
        if (!UI_IMPORT.test(String(node.source.value))) return;
        for (const specifier of node.specifiers) uiComponents.add(specifier.local.name);
      },
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !uiComponents.has(node.name.name)) return;
        const attribute = node.attributes.find(
          (attr) => attr.type === "JSXAttribute" && attr.name.name === "className",
        );
        if (!attribute) return;
        const strings = [];
        collectStrings(context, attribute.value, strings);
        const offending = [...new Set(strings.flatMap((value) => value.split(/\s+/)))]
          .filter(Boolean)
          .map((cls) => [cls, classifyClass(cls)])
          .filter(([, reason]) => reason !== null);
        if (offending.length === 0) return;
        context.report({
          node: attribute,
          messageId: "notLayout",
          data: {
            name: node.name.name,
            classes: offending.map(([cls, reason]) => `${cls} (${reason})`).join(", "),
          },
        });
      },
    };
  },
};
