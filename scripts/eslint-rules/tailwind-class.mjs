// Shared by the UI lint rules (docs/adr/0011-ui-components-own-appearance-and-state.md).

/** Splits a Tailwind class into its variants and its utility, without the important (!) and negative (-) marks. */
export function splitClass(cls) {
  const variants = cls.split(":");
  const utility = variants.pop().replace(/^-?!|!$/g, "").replace(/^-/, "");
  return { variants, utility };
}
