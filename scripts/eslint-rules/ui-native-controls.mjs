// ESLint rule: feature code does not render native controls (button, input, select, textarea,
// summary). Every reusable control has one component in @/components/ui, which owns its look
// and states (docs/adr/0011-ui-components-own-appearance-and-state.md, rule 5).

const NATIVE_CONTROLS = new Set(["button", "input", "select", "textarea", "summary"]);
// An element that is never shown has no look to own.
const INVISIBLE_CLASS = /(?:^|[\s"'`])(?:hidden|sr-only)(?:$|[\s"'`])/;

function attribute(node, name) {
  return node.attributes.find((attr) => attr.type === "JSXAttribute" && attr.name.name === name);
}

function isInvisibleInput(node, sourceCode) {
  const type = attribute(node, "type");
  if (type?.value?.type === "Literal" && type.value.value === "hidden") return true;
  if (type?.value?.type !== "Literal" || type.value.value !== "file") return false;
  const className = attribute(node, "className");
  return className !== undefined && INVISIBLE_CLASS.test(sourceCode.getText(className));
}

const rule = {
  meta: {
    type: "problem",
    schema: [],
    messages: {
      native:
        "Native <{{name}}> in feature code. Use the component from @/components/ui (or add a variant or component there): ADR 0011, rule 5.",
    },
  },
  create(context) {
    const { sourceCode } = context;
    return {
      JSXOpeningElement(node) {
        if (node.name.type !== "JSXIdentifier" || !NATIVE_CONTROLS.has(node.name.name)) return;
        if (node.name.name === "input" && isInvisibleInput(node, sourceCode)) return;
        context.report({ node, messageId: "native", data: { name: node.name.name } });
      },
    };
  },
};

export default rule;
