# Style guide: color contract

This is the binding color contract of the UnoSim GUI. The Button SSOT
(`ssot/ssot_function_definition_Buttons.md`) and the feature SSOTs refer to it.
It covers the dark theme, which is the only theme the application ships.

## 1. Scope

The contract governs **controls, status displays and normal GUI badges**:
buttons, menus, toolbar icons, toggles, tabs, telemetry, notices and toasts.

**Content colors** are outside its role rules and documented here only so that
they are not mistaken for status:

| Content color | Where | Why it may use any hue, red included |
| --- | --- | --- |
| Physical board and part colors | board SVGs, LEDs, wires | they show the real hardware |
| Board color presets | Settings → board color | the learner chooses them; stored values stay valid |
| Syntax and editor theme colors | Monaco (`vs-dark`; background, text, line numbers, selection from `--color-editor-*`) | editor theme |
| Plot series colors | Serial Plotter (`--plot-1` … `--plot-8`) | data series; the learner can change each |

Content colors never carry a status meaning, and a status never borrows a
content color.

## 2. Roles and tokens

Use the token, never a raw palette value. Values are the current dark-theme
values in `client/src/index.css`; contrast is against `--background`
(`#121212`) unless stated otherwise (WCAG 2.2 relative luminance, sRGB).
A palette name in the Value column (gray-500, cyan-300, …) means the exact
Tailwind v4 value, written as `oklch(…)` in `index.css`; the tokens replaced
those palette classes without changing a pixel.

| Role | Token(s) | Value | Use | Contrast |
| --- | --- | --- | --- | --- |
| Text | `--foreground` | `#fafafa` | normal text | 18.0:1 |
| Secondary text, inactive | `--muted-foreground` | `#a1a1a1` | labels, hints, idle status | 7.3:1 |
| Surfaces | `--background`, `--card`, `--popover`, `--muted` | grays | panels, menus | – |
| Borders | `--border`, `--input` | `#262626` | outlines, separators | decorative |
| **Primary action / selection** | `--primary`, `--primary-hover`, `--primary-foreground` | `#15803d`, `#166534`, `#fafafa` | the one main action of a view (Start, Senden, Weiter, Übernehmen, Done), selected panel in the mobile navigation | 4.8:1 and 6.8:1 for the text on it |
| Hover surface, focus ring | `--accent`, `--ring` | green `hsl(142 86% 28%)` | hover of outline/ghost controls, focus ring | 4.6:1 for text on it; ring 4.0:1 |
| **Neutral action** | `outline`, `ghost`, `secondary` button variants | – | every other action, **including delete and clear** | as text |
| Toolbar icon hover | `--muted` | `hsl(0 0% 15%)` | hover surface of `ToolbarIconButton`, so the icon keeps its state color (active, inactive, error) on hover | state colors ≥ 4.5:1 on it |
| Run state | `--color-run-stop`, `--color-run-stop-hover` | `#c2410c`, `#9a3412` | the Stop button while a simulation runs | 5.0:1 and 7.0:1 for white |
| **Success** | `--color-status-success` | `#22c55e` | success, "in use" checkmarks, Tutor ready | 8.2:1 |
| **Warning** | `--color-status-warning` | `#f97316` | warnings, dropped serial bytes, legacy engine | 6.7:1 |
| **Error** | `--color-status-error` (text), `--destructive` (surface) | `#ff6b6b`, `hsl(0 63% 31%)` | error text, error borders, error toasts | 6.8:1; toast text 9.5:1 on its surface |
| **Information / busy** | `--color-accent-cyan` | `#06b6d4` | info, busy, telemetry values | 7.7:1 |
| Rating | `--color-rating` | `#f59e0b` | Tutor stars | 8.7:1 |
| Data: serial direction | `--color-data-rx`, `--color-data-tx` | `#60a5fa`, `#a78bfa` | RX/TX badges | 7.4:1, 6.9:1 |
| Data: active pin | `--color-data-pin-active` | `#fbbf24` | synthetic HIGH/PWM indicator on the board, mixed with black by brightness | – |
| Data: Pin Monitor | `--color-data-pin-high`, `--color-data-pin-high-border`, `--color-data-pin-pwm` | green-500, green-400, amber-500 | a HIGH pin and a PWM pin in the Pin Monitor | 8.4:1, –, 8.8:1 |
| Data categories | `--color-data-blue`, `-cyan`, `-green`, `-yellow`, `-orange`, `-purple`, `-teal`; badge surfaces `--color-data-{blue,cyan,green,yellow}-surface`; applied through `client/src/lib/data-colors.ts` | Tailwind 400 tones (teal 600); surfaces 600 at 20 % (yellow at 10 %) | I/O modes, debug senders and protocols, file types | 5.1:1 to 11.9:1; on the badge surfaces 6.0:1 to 10.5:1 |
| Panel title | `--color-panel-title` | `#fff` | title text and icon of a panel header and of the app header | 18.7:1 |
| Simulate action | `--color-on-action`, `--color-action-busy`, `--color-pause`, `--color-pause-border`, `--color-pause-foreground` | `#fff`, gray-500, yellow-400 (at 90 %), orange-500 (at 50 %), orange-900 | text on Simulate/Stop; Simulate while it compiles or starts, and disabled; the Pause segment, its left edge and its icon | white on busy 4.8:1; pause icon 4.9:1 |
| Status bar ink | `--color-cockpit-ink` | `#fff` at 50 %, 30 %, 10 % | Sim cockpit labels (50 %), separators (30 %), column rules (10 %) | labels 5.3:1; separators decorative |
| Overlays | `--color-scrim`, `--color-floating-toolbar` | `#000` at 80 %, 95 % | backdrop behind a modal dialog; mobile floating toolbar | – |
| Diagram paper | `--color-diagram-paper` | `#fff` | background of a rendered UML diagram | – |
| Quiet text | `--color-empty-value`, `--color-loading-text` | gray-400, gray-500 | dash of an empty I/O Registry cell; board image loading and load failure | 7.2:1; 3.9:1 (below target, unchanged) |
| Count badge | `--color-count-badge` (surface at 30 %), `--color-count-badge-foreground` | cyan-600, cyan-300 | debug message counter | 8.7:1 on its surface |
| 404 page | `--color-not-found-page`, `--color-not-found-title`, `--color-not-found-text` | gray-50, gray-900, gray-600 | page, title and text of the 404 page | on the dark card 1.0:1 and 2.3:1 (below target, unchanged) |
| Disabled | `opacity-50` | – | disabled controls (exempt from contrast, WCAG 1.4.3) | – |

`client/src/lib/status-semantics.ts` maps application states (success, error,
warning, info, busy, idle) to these tokens; status components use it.

## 3. Rules

1. **Red means error.** In controls, status displays and badges red is
   reserved for errors. Deleting, clearing and resetting are neutral actions:
   neutral at rest, on hover and on focus. Their label, tooltip, keyboard
   access and any confirmation stay; the confirmation's action is neutral too.
2. **Roles stay apart.** Error surfaces (`--destructive`) are for error toasts
   and messages only; a button never uses them. Data categories never reuse a
   status token, and a status never uses a category color. The serial TX
   direction, a HIGH pin and a plot series are data, not errors.
3. **Never by color alone.** A status also has text or a symbol: an error
   message says what failed, a check mark is a ✓, a warning value is labeled.
4. **Contrast.** Normal text and icons with text meaning: at least 4.5:1;
   large text (≥ 18.66 px bold or ≥ 24 px) at least 3:1; boundaries and focus
   indicators of controls at least 3:1. Each state counts: rest, hover, focus,
   pressed. Disabled controls are exempt.
5. **Tokens only.** No raw hex literals and no raw Tailwind palette utilities
   (any hue, `white` and `black`, with or without opacity) in `client/src`.
   Add a role token instead (CSS variable in
   `index.css`, mapping in `tailwind.config.ts`, a row in this table). Dynamic
   variables that Tailwind or Radix set at runtime (for example
   `--radix-dropdown-menu-content-transform-origin`, Tailwind's own
   `--color-gray-*`) are not ours to define and must not be removed.
6. **Technical adapters.** Where an API needs a concrete value (the native
   color input of the Serial Plotter needs hex, Monaco needs theme colors), read
   it from the token at runtime instead of copying it; Monaco keeps `vs-dark`.

## 4. Gates

- `npm run check:raw-hex` — no new raw hex literals in changed files.
- `tests/client/color-contract.test.ts` — every color token that
  `tailwind.config.ts` maps is defined; the contrast pairs of section 2 meet
  their targets; no raw red/rose palette utilities; error surfaces only in the
  error role.
- `e2e/color-contrast.spec.ts` — computed colors in the browser: Start, the
  primary actions of the Tutor and the settings, the delete menu entry and its
  confirmation, clear actions, the active and inactive workspace toggles on
  hover (icon against the opaque hover surface), at rest and on hover, and that
  none of the neutral actions is red.

- `unosim/ui-classname-layout-only` (ESLint, `npm run lint`) — a call site
  passes only layout classes to a component from `components/ui`; colors and
  states live in the component (section 6).
- `unosim/no-raw-colors` (ESLint, `npm run lint`) — no raw palette color
  class (`text-blue-400`, `hover:bg-white/10`, …) in any string of
  `client/src` outside `components/ui`, including class helpers and lookup
  tables.

## 5. Visual checklist

Before a change to colors, check in the browser at normal size and at XXL:

- [ ] Start, Stop and the busy state of the simulate button: readable, Stop not red.
- [ ] Tutor: Tutor einrichten, Frage starten, Senden, Weiter, Übernehmen; error notice red with text.
- [ ] Settings dialog: Done at rest and on hover; board color presets unchanged.
- [ ] Sketch tabs: ⋯ → Delete File and its confirmation neutral, label and confirmation kept.
- [ ] Serial monitor, compiler and debug output: clear actions neutral at rest, hover and focus.
- [ ] Toolbar icons (workspace toggles, output toolbars): active, inactive and error colors readable on hover.
- [ ] Serial monitor: RX/TX badges, telemetry labels and values, dropped bytes in warning color.
- [ ] I/O Registry: green check for use, gray dash for no use, conflict marked with error color and text.
- [ ] Board: active pins amber, not red; physical parts unchanged.
- [ ] Mobile navigation: one selection color, inactive buttons gray.
- [ ] Toasts: errors red with title and text; others neutral.

## 6. Who owns the look

This contract says which token serves which role. Which code applies it is
set by ADR 0011 (`docs/adr/0011-ui-components-own-appearance-and-state.md`):
each control has one component in `client/src/components/ui/`, and that
component owns its colors and all of its states. A call site picks a named
variant or prop and passes layout classes only. A look that no variant offers
becomes a new variant, not a class string at the call site.

Form controls: `Input` (`density` default or `compact`), `Textarea` and `Select`
(`size` default or `sm`) share the field look: `border-input`, `bg-background`,
`ring` on `focus-visible`, half opacity when disabled. Use `sm`/`compact` for
filter rows in panel headers and `default` in dialogs and forms. `Select` keeps
the native `<select>`, so `getByRole("combobox")` and `selectOption` work.

Other native controls have one wrapper each: `Slider` (range), `ColorInput` (hidden
color picker opened by its label), `RowButton` (full-width message row),
`SegmentButton` (tab-like switcher segment), `Radio` (native radio button; group with
a shared `name` in a `<fieldset>`) and `Checkbox`. Numbers use
`Input type="number"`. A native `<button>`, `<input>`, `<select>` or `<textarea>`
in feature code means a component or variant is missing; the lint rule
`unosim/ui-native-controls` fails on it (hidden file/hidden inputs are exempt).
