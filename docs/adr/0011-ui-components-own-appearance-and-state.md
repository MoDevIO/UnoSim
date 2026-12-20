# ADR 0011: UI components own appearance and state

- Status: Accepted
- Date: 2026-12-20
- Owners: UnoSim maintainers
- Related: `client/src/STYLE_GUIDE.md` (color contract: which token serves
  which role), `ssot/ssot_function_definition_Buttons.md` (Button API)

## Context

The resize handles of the workspace looked and behaved differently although
they all render `ResizableHandle` from `client/src/components/ui/resizable.tsx`:

- The green hover highlight was added as `className` at a single call site (the
  column handle of the experimental workspace). The other handles never got it.
- The drag highlight at that call site targeted `data-[state=dragging]`.
  react-resizable-panels 4 sets `data-separator="active"` instead, so the
  highlight stopped working with the upgrade and nobody noticed.
- The highlight was painted below positioned panel headers, which only became
  visible once it had a color.

The root cause is not specific to resize handles: when a call site styles the
look or the states of a shared component, every other use of that component
diverges, and a library change can switch the styling off without a failing
test. The same applies to buttons, tabs, inputs, menus and any future
component.

## Decision

1. Every reusable control (button, tab, resize handle, input, textarea, menu
   item, disclosure, tooltip, panel header, …) has exactly one component in
   `client/src/components/ui/`.
2. That component owns the control's appearance and all of its states: rest,
   hover, focus-visible, active/dragging, selected, disabled and error. Colors
   come only from the tokens in `client/src/styles/theme-tokens.css`.
3. Deviations are named variants of the component (`variant`, `size`, `tone`,
   implemented with `cva`), never classes added at the call site.
4. At a call site, `className` on a `ui/` component carries layout only:
   spacing, size, position, flex/grid placement and visibility (`hidden`).
   Colors, borders, rings, opacity and state selectors (`hover:`, `focus:`,
   `focus-visible:`, `active:`, `disabled:`, `data-[…]:`, `aria-[…]:`,
   `group-hover:`) are not allowed there.
5. A native element (`<button>`, `<input>`, `<textarea>`, `<summary>`, …) must
   not re-implement a control that a `ui/` component already provides. If no
   component fits, a new `ui/` component or a new variant is added, so the next
   use gets it for free.
6. Feature-specific markup that is not a reusable control (a table cell, a
   legend swatch in a chart) may style its own states, but only with tokens, not
   with raw colors such as `text-blue-400` or `ring-white/20`.
7. A component addresses states through the attributes its underlying library
   actually sets (for example `data-separator` in react-resizable-panels 4,
   `data-state` in Radix). Each component has a test that checks its state
   styling is applied, so a library upgrade that renames an attribute fails a
   test instead of silently dropping the styling.

## Consequences

- A visual change to a control is made once, in its component, and applies
  everywhere.
- Call sites become shorter; the component API (variants) documents which
  looks exist.
- New controls cost a component or a variant up front instead of an inline
  class string.
- The existing call sites that broke rules 4 to 6 were migrated with this
  ADR. New components: `LinkButton`, `Textarea`, `DisclosureSummary`,
  `HoverHint`, `ListItemButton`, `AppTabClose`; new Button variants `menuRow`,
  `navToggle`, `swatch` and sizes `iconLg`, `swatch`; `status` on `TabsTrigger`
  and `info` on `ToolbarIconButton`.
- The ESLint rule `unosim/ui-classname-layout-only`
  (`scripts/eslint-rules/ui-classname-layout-only.mjs`) enforces rule 4 for
  every component imported from `@/components/ui/*` in `client/src`. It reads
  string literals, template literals, `cn`/`clsx` arguments, conditionals,
  object keys and `const` strings of the same file. `npm run lint`, the
  pre-commit hook and CI run it; `npm run test:eslint-rules` tests the rule.
- The rule cannot see classes computed by a function call at the call site
  (for example a status helper); such cases still need review and belong in
  a component prop, as `status` on `TabsTrigger` shows.
- Not yet enforced: rule 5 for native `<select>` (no `ui/` select exists yet)
  and a lint rule against native controls in feature code. Both follow in a
  separate change.

## Alternatives considered

- **Review only, no rule:** rejected. The resize handle shows that such
  divergence passes review because each change looks reasonable on its own.
- **A written style guide without enforcement:** rejected for the same reason;
  it is kept implicitly in the components and their variants instead.

## Update 2026-12-20: Select

`client/src/components/ui/select.tsx` now provides the select control (native
`<select>`, variants `default` and `sm`), and `Input` has a `compact` density
for the debug search field; all 14 native selects in `client/src` use it. Rule 5
is therefore met for `<select>`; the lint rule against native controls in
feature code is still open.

## Update 2026-12-20: native controls rule

`unosim/ui-native-controls` (`scripts/eslint-rules/ui-native-controls.mjs`) is
enforced at `error` for `client/src/**/*.tsx` outside `components/ui/`. It flags
JSX `<button>`, `<input>`, `<select>`, `<textarea>` and `<summary>`. Exceptions
are controls that are never shown: `<input type="hidden">` and
`<input type="file">` whose `className` contains `hidden` or `sr-only`. The new
wrappers `Slider`, `ColorInput`, `RowButton` and `SegmentButton`, the `pauseEnd`
button variant and the `fill` size cover the remaining former native controls.
`npm run test:eslint-rules` tests the rule. The "Not yet enforced" item above is
done.

## Update 2026-12-20: Rule 6 enforced

`unosim/no-raw-colors` (`scripts/eslint-rules/no-raw-colors.mjs`) is enforced at
`error` for `client/src/**/*.{ts,tsx}` outside `components/ui/`. It flags raw
Tailwind palette color classes (any hue, `white` and `black`, with variants,
`!` and opacity) in every string literal and template string, not only in
`className`: class helpers such as the simulate button's and lookup tables such
as `client/src/lib/data-colors.ts` carry class names too. It shares the class
parsing (`splitClass` in `scripts/eslint-rules/tailwind-class.mjs`) with
`unosim/ui-classname-layout-only`.

The former raw colors in feature code now use role tokens in
`client/src/index.css`, mapped in `tailwind.config.ts` and listed in
`client/src/STYLE_GUIDE.md`, section 2. Each token has the exact Tailwind v4
value of the class it replaced, so the rendered colors are unchanged. The two
dialog scrims in `components/ui` use the new `--color-scrim` token as well.

Still open: the `pauseEnd` variant of `components/ui/button.tsx` keeps
`border-orange-500/50 bg-yellow-400/90 hover:bg-yellow-400`, which breaks
rule 2. Its state test asserts these class names, so moving it to tokens
changes that test and is left for a separate change.
