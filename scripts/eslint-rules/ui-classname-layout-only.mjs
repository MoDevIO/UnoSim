// ESLint rule: className on a component from @/components/ui/* carries layout only.
// Colors, borders, rings, opacity and state selectors belong to the component itself
// (docs/adr/0011-ui-components-own-appearance-and-state.md).

const UI_IMPORT_PREFIX = "@/components/ui/";

// Variants that style a state of the element instead of its placement.
const STATE_VARIANTS = new Set([
  "focus",
  "focus-visible",
  "focus-within",
  "active",
  "disabled",
  "enabled",
  "checked",
  "open",
  "visited",
  "target",
  "invalid",
  "required",
]);
const STATE_VARIANT_PREFIXES = ["group", "peer", "data-", "aria-", "["];

function isStateVariant(variant) {
  if (STATE_VARIANTS.has(variant) || variant.endsWith("hover")) return true;
  return STATE_VARIANT_PREFIXES.some((prefix) => variant.startsWith(prefix));
}

// text-* values that set alignment, size, wrapping or the shared type scale, not a color.
const TEXT_LAYOUT_VALUES = new Set([
  "left",
  "center",
  "right",
  "justify",
  "start",
  "end",
  "xs",
  "sm",
  "base",
  "lg",
  "ellipsis",
  "clip",
  "wrap",
  "nowrap",
  "balance",
  "pretty",
]);
const TEXT_SIZE_XL = /^\d?xl$/;
const TEXT_ARBITRARY_SIZE = /^\[(?:\d|length:)[^\]]*\]$/;

function isTextLayout(value) {
  return (
    TEXT_LAYOUT_VALUES.has(value) ||
    value.startsWith("ui-") ||
    TEXT_SIZE_XL.test(value) ||
    TEXT_ARBITRARY_SIZE.test(value)
  );
}

const COLOR_OR_EFFECT_UTILITIES = new Set([
  "bg",
  "ring",
  "outline",
  "shadow",
  "fill",
  "stroke",
  "decoration",
  "accent",
  "caret",
  "from",
  "to",
  "via",
  "divide",
  "placeholder",
]);

// border-* values that set width, side or style, not a color.
const BORDER_LAYOUT_VALUES = new Set([
  "x",
  "y",
  "t",
  "b",
  "l",
  "r",
  "s",
  "e",
  "collapse",
  "separate",
  "none",
  "solid",
  "dashed",
  "dotted",
  "double",
  "hidden",
  "spacing",
]);
const BORDER_WIDTH = /^\[?\d/;

function isBorderColor(utility) {
  if (!utility.startsWith("border-")) return false;
  const value = utility.slice("border-".length);
  const head = value.split("-")[0];
  return !BORDER_LAYOUT_VALUES.has(head) && !BORDER_WIDTH.test(value);
}

/** Returns why a single Tailwind class is not a layout class, or null. */
export function classifyClass(cls) {
  const parts = cls.split(":");
  const utility = parts.pop().replace(/^-?!|!$/g, "").replace(/^-/, "");
  if (parts.some(isStateVariant)) return "state selector";
  if (utility.startsWith("text-") && !isTextLayout(utility.slice("text-".length))) {
    return "text color";
  }
  if (COLOR_OR_EFFECT_UTILITIES.has(utility.split("-")[0])) return "color or effect";
  if (isBorderColor(utility)) return "border color";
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

function collectObjectKeys(context, node, out, seen) {
  for (const property of node.properties) {
    if (property.type !== "Property") continue;
    if (property.key.type === "Identifier" && !property.computed) out.push(property.key.name);
    else collectStrings(context, property.key, out, seen);
  }
}

// For each node type: the child nodes whose strings end up in className.
const CHILDREN = {
  JSXExpressionContainer: (node) => [node.expression],
  ConditionalExpression: (node) => [node.consequent, node.alternate],
  LogicalExpression: (node) => [node.left, node.right],
  CallExpression: (node) => node.arguments,
  ArrayExpression: (node) => node.elements,
  TemplateLiteral: (node) => node.expressions,
  TSAsExpression: (node) => [node.expression],
  TSSatisfiesExpression: (node) => [node.expression],
  TSNonNullExpression: (node) => [node.expression],
};

function collectStrings(context, node, out, seen = new Set()) {
  if (!node) return;
  if (node.type === "Literal") {
    if (typeof node.value === "string") out.push(node.value);
    return;
  }
  if (node.type === "TemplateLiteral") {
    for (const quasi of node.quasis) out.push(quasi.value.cooked ?? "");
  }
  if (node.type === "ObjectExpression") {
    collectObjectKeys(context, node, out, seen);
    return;
  }
  if (node.type === "Identifier") {
    collectStrings(context, resolveIdentifier(context, node, seen), out, seen);
    return;
  }
  const children = CHILDREN[node.type]?.(node) ?? [];
  for (const child of children) collectStrings(context, child, out, seen);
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
        if (!String(node.source.value).startsWith(UI_IMPORT_PREFIX)) return;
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
