/** The board colour used until the learner picks one, and for any stored value that is not a hex colour. */
export const DEFAULT_BOARD_COLOR = "var(--color-brand-primary)";

const HEX_COLOR = /^#[0-9a-f]{6}$/i;

/**
 * The board colour is substituted into SVG markup that is rendered as HTML, so only
 * a plain #rrggbb value may pass; anything else (a tampered localStorage entry, an
 * attribute-breaking string) becomes the default colour.
 */
export function sanitizeBoardColor(value: string | null | undefined): string {
  return typeof value === "string" && HEX_COLOR.test(value) ? value : DEFAULT_BOARD_COLOR;
}
