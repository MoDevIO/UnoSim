import type { OutputLine } from "@shared/schema";

/**
 * Serial screen model: turns the serial text into the lines the monitor shows, the way a small terminal would.
 *
 * The text is written at a cursor (row, column), so a sketch can redraw in place: `ESC[H` moves the cursor to the
 * top left, the next frame overwrites the previous one instead of scrolling. The screen has no fixed height:
 * row 0 is the first line the monitor keeps, and `ESC[2J` clears everything and starts again at row 0.
 *
 * Supported:
 * - `\n` (and `\f`, `\v`) next line, column 0. CRLF arrives as `\n` already (see the runtimes).
 * - `\r` column 0; the line is cleared when text follows, so `"100%\r5%"` shows `5%`, not `5%0%`.
 * - `\b` one column left; at the end of the line it also removes the character.
 * - `\t` four spaces. `\x07` (bell) is not shown, the monitor rings it.
 * - CSI `ESC[…X`: cursor `A B C D G H f`, erase `J K`, save/restore `s u`, and SGR `m`: bold, dim, italic,
 *   underline, inverse, strikethrough, the 16 colors (30–37, 90–97, background 40–47, 100–107), 256 colors
 *   (`38;5;n`) and RGB (`38;2;r;g;b`). Private modes (`ESC[?25l`) and every other sequence are removed.
 *   An `ESC` followed by another character drops both.
 * Other control characters are not shown. An unfinished sequence at the end of the text waits for the rest.
 * Erased and padded cells have no style.
 */

/** A color: 0–15 one of the 16 terminal colors (theme variables `--ansi-0` … `--ansi-15`), or `#rrggbb`. */
export type SerialColor = number | string;

export interface SerialStyle {
  readonly fg?: SerialColor;
  readonly bg?: SerialColor;
  readonly bold?: boolean;
  readonly dim?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  readonly inverse?: boolean;
  readonly strike?: boolean;
}

export interface SerialSpan {
  readonly text: string;
  readonly style: SerialStyle;
}

/** One line of the screen; `spans` is there only when some of its text has a style. */
export interface SerialScreenLine {
  readonly text: string;
  readonly spans?: readonly SerialSpan[];
}

const ESC = "\x1b";
const TAB_SPACES = "    ";
const CSI_FINAL_MIN = 0x40;
const CSI_FINAL_MAX = 0x7e;
const PLAIN = 0;

/** Renders `output` (the serial text as lines, see serial-line-model) as the lines of the screen. */
export function renderSerialScreen(output: readonly OutputLine[]): SerialScreenLine[] {
  const screen = new SerialScreen();
  for (const line of output) {
    screen.write(line.text);
    if (line.complete) screen.lineFeed();
  }
  return screen.result();
}

/** The CSS for a span: color variables for the 16 colors, inverse swaps foreground and background. */
export function serialStyleCss(style: SerialStyle): Record<string, string> {
  const css: Record<string, string> = {};
  const fg = style.inverse ? style.bg : style.fg;
  const bg = style.inverse ? style.fg : style.bg;
  if (fg !== undefined) css.color = cssColor(fg);
  else if (style.inverse) css.color = "var(--background)";
  if (bg !== undefined) css.backgroundColor = cssColor(bg);
  else if (style.inverse) css.backgroundColor = "var(--foreground)";
  if (style.bold) css.fontWeight = "bold";
  if (style.dim) css.opacity = "0.6";
  if (style.italic) css.fontStyle = "italic";
  const decorations = [style.underline ? "underline" : "", style.strike ? "line-through" : ""].filter(Boolean);
  if (decorations.length > 0) css.textDecoration = decorations.join(" ");
  return css;
}

function cssColor(color: SerialColor): string {
  return typeof color === "number" ? `var(--ansi-${color})` : color;
}

/** The 256-color palette: 0–15 the terminal colors, 16–231 a 6×6×6 cube, 232–255 grays. */
function color256(index: number): SerialColor | undefined {
  if (!Number.isInteger(index) || index < 0 || index > 255) return undefined;
  if (index < 16) return index;
  if (index >= 232) return hexColor(8 + (index - 232) * 10, 8 + (index - 232) * 10, 8 + (index - 232) * 10);
  const cube = index - 16;
  const level = (value: number) => (value === 0 ? 0 : 55 + value * 40);
  return hexColor(level(Math.floor(cube / 36)), level(Math.floor(cube / 6) % 6), level(cube % 6));
}

function hexColor(red: number, green: number, blue: number): string | undefined {
  const parts = [red, green, blue];
  if (!parts.every((value) => Number.isInteger(value) && value >= 0 && value <= 255)) return undefined;
  return `#${parts.map((value) => value.toString(16).padStart(2, "0")).join("")}`;
}

/** SGR codes that only switch an attribute on or off. */
const SGR_FLAGS: Readonly<Record<number, Partial<SerialStyle>>> = {
  1: { bold: true, dim: undefined },
  2: { dim: true, bold: undefined },
  3: { italic: true },
  4: { underline: true },
  7: { inverse: true },
  9: { strike: true },
  21: { underline: true },
  22: { bold: undefined, dim: undefined },
  23: { italic: undefined },
  24: { underline: undefined },
  27: { inverse: undefined },
  29: { strike: undefined },
};

/** Applies the SGR parameters `codes` to `style` and returns the new style. */
function applySgr(style: SerialStyle, codes: readonly number[]): SerialStyle {
  let next: SerialStyle = style;
  let index = 0;
  while (index < codes.length) {
    const code = codes[index];
    index++;
    if (code === 38 || code === 48) {
      const { color, used } = extendedColor(codes, index);
      index += used;
      if (color !== undefined) next = { ...next, [code === 38 ? "fg" : "bg"]: color };
    } else {
      next = code === 0 ? {} : { ...next, ...sgrChange(code) };
    }
  }
  return next;
}

/** What a single SGR code other than 0, 38 and 48 changes. */
function sgrChange(code: number): Partial<SerialStyle> {
  if (code in SGR_FLAGS) return SGR_FLAGS[code];
  if (code >= 30 && code <= 37) return { fg: code - 30 };
  if (code >= 90 && code <= 97) return { fg: code - 82 };
  if (code >= 40 && code <= 47) return { bg: code - 40 };
  if (code >= 100 && code <= 107) return { bg: code - 92 };
  if (code === 39) return { fg: undefined };
  if (code === 49) return { bg: undefined };
  return {};
}

/** Reads `5;n` or `2;r;g;b` after a 38/48; returns the color and how many parameters it used. */
function extendedColor(codes: readonly number[], start: number): { color?: SerialColor; used: number } {
  if (codes[start] === 5) return { color: color256(codes[start + 1] ?? -1), used: 2 };
  if (codes[start] === 2) return { color: hexColor(codes[start + 1] ?? -1, codes[start + 2] ?? -1, codes[start + 3] ?? -1), used: 4 };
  return { used: codes.length - start };
}

function parseParams(params: string): number[] {
  return params.split(";").map((part) => Number.parseInt(part, 10) || 0);
}

function styleKey(style: SerialStyle): string {
  return [style.fg, style.bg, style.bold, style.dim, style.italic, style.underline, style.inverse, style.strike]
    .map((value) => (value === undefined || value === false ? "" : String(value)))
    .join("|");
}

/** A line while it is written: `styles` holds a style id per character, and is missing while all are plain. */
interface Row {
  text: string;
  styles?: number[];
}

class SerialScreen {
  private readonly rows: Row[] = [];
  private row = 0;
  private col = 0;
  private savedRow = 0;
  private savedCol = 0;
  /** Set by `\r`: the line is cleared when text is written before the cursor moves elsewhere. */
  private clearOnWrite = false;
  private styleId = PLAIN;
  private readonly sgrResults = new Map<string, number>();
  private readonly styleIds = new Map<string, number>([[styleKey({}), PLAIN]]);
  private readonly styles: SerialStyle[] = [{}];

  /** Writes one line's text (without its `\n`). */
  write(text: string): void {
    let runStart = 0;
    let index = 0;
    while (index < text.length) {
      const code = text.codePointAt(index) ?? 0;
      if (code >= 0x20 && code !== 0x7f) {
        index++;
        continue;
      }
      this.print(text.slice(runStart, index));
      index = text[index] === ESC ? this.escape(text, index) : this.control(text[index], index + 1);
      runStart = index;
    }
    this.print(text.slice(runStart, index));
  }

  lineFeed(): void {
    this.moveTo(this.row + 1, 0);
  }

  result(): SerialScreenLine[] {
    return this.rows.map((row) =>
      row.styles?.some((id) => id !== PLAIN) ? { text: row.text, spans: this.spans(row.text, row.styles) } : { text: row.text },
    );
  }

  private spans(text: string, styles: readonly number[]): SerialSpan[] {
    const spans: SerialSpan[] = [];
    let start = 0;
    for (let index = 1; index <= text.length; index++) {
      if (index === text.length || styles[index] !== styles[start]) {
        spans.push({ text: text.slice(start, index), style: this.styles[styles[start] ?? PLAIN] });
        start = index;
      }
    }
    return spans;
  }

  /** Overwrites the line at the cursor with `run` and moves the cursor behind it. */
  private print(run: string): void {
    if (run.length === 0) return;
    const row = this.rowAtCursor();
    const keep = this.clearOnWrite ? 0 : Math.min(this.col, row.text.length);
    const pad = this.col - keep;
    const tailStart = this.col + run.length;
    const tail = this.clearOnWrite ? "" : row.text.slice(tailStart);
    if (row.styles || this.styleId !== PLAIN) this.styleRun(row, run.length);
    row.text = row.text.slice(0, keep) + " ".repeat(pad) + run + tail;
    this.col += run.length;
    this.clearOnWrite = false;
  }

  /** Gives the `length` characters at the cursor the current style (before the row's text is changed). */
  private styleRun(row: Row, length: number): void {
    const styles = row.styles ?? new Array<number>(row.text.length).fill(PLAIN);
    if (this.clearOnWrite) styles.length = 0;
    while (styles.length < this.col) styles.push(PLAIN);
    for (let index = this.col; index < this.col + length; index++) styles[index] = this.styleId;
    row.styles = styles;
  }

  /** Handles one control character; returns the index after it. */
  private control(char: string, next: number): number {
    switch (char) {
      case "\n":
      case "\f":
      case "\v":
        this.lineFeed();
        break;
      case "\r":
        this.moveTo(this.row, 0);
        this.clearOnWrite = true;
        break;
      case "\b":
        this.backspace();
        break;
      case "\t":
        this.print(TAB_SPACES);
        break;
      default:
        break; // bell and the rest: not shown
    }
    return next;
  }

  private backspace(): void {
    if (this.col === 0) return;
    const row = this.rows[this.row];
    if (row !== undefined && this.col >= row.text.length) this.cut(row, 0, this.col - 1);
    this.moveTo(this.row, this.col - 1);
  }

  /** Handles the escape sequence at `start`; returns the index after it (the text's end if it is unfinished). */
  private escape(text: string, start: number): number {
    if (start + 1 >= text.length) return text.length;
    if (text[start + 1] !== "[") return start + 2;
    for (let index = start + 2; index < text.length; index++) {
      const code = text.codePointAt(index) ?? 0;
      if (code >= CSI_FINAL_MIN && code <= CSI_FINAL_MAX) {
        this.csi(text.slice(start + 2, index), text[index]);
        return index + 1;
      }
    }
    return text.length;
  }

  private csi(params: string, final: string): void {
    if (params.startsWith("?")) return; // private modes such as hiding the cursor
    if (final === "m") {
      this.sgr(params);
      return;
    }
    const numbers = parseParams(params);
    const first = numbers[0] ?? 0;
    const count = Math.max(1, first);
    switch (final) {
      case "A":
        this.moveTo(this.row - count, this.col);
        break;
      case "B":
        this.moveTo(this.row + count, this.col);
        break;
      case "C":
        this.moveTo(this.row, this.col + count);
        break;
      case "D":
        this.moveTo(this.row, this.col - count);
        break;
      case "G":
        this.moveTo(this.row, count - 1);
        break;
      case "H":
      case "f":
        this.moveTo(count - 1, Math.max(1, numbers[1] ?? 0) - 1);
        break;
      case "J":
        this.eraseScreen(first);
        break;
      case "K":
        this.eraseLine(first);
        break;
      case "s":
        this.savedRow = this.row;
        this.savedCol = this.col;
        break;
      case "u":
        this.moveTo(this.savedRow, this.savedCol);
        break;
      default:
        break; // everything else: removed
    }
  }

  /** Applies an SGR sequence; the result per style and parameters is kept, animations repeat the same few. */
  private sgr(params: string): void {
    const cacheKey = `${this.styleId};${params}`;
    let id = this.sgrResults.get(cacheKey);
    if (id === undefined) {
      const style = applySgr(this.styles[this.styleId], parseParams(params));
      const key = styleKey(style);
      id = this.styleIds.get(key);
      if (id === undefined) {
        id = this.styles.length;
        this.styles.push(style);
        this.styleIds.set(key, id);
      }
      this.sgrResults.set(cacheKey, id);
    }
    this.styleId = id;
  }

  /** `ESC[J` (0: cursor to end, 1: start to cursor, 2/3: all; all also moves the cursor to the top left). */
  private eraseScreen(mode: number): void {
    if (mode === 0) {
      this.rows.length = Math.min(this.rows.length, this.row + 1);
      this.eraseLine(0);
    } else if (mode === 1) {
      for (let row = 0; row < Math.min(this.row, this.rows.length); row++) this.rows[row] = { text: "" };
      this.eraseLine(1);
    } else {
      this.rows.length = 0;
      this.moveTo(0, 0);
    }
  }

  /** `ESC[K` (0: cursor to end of line, 1: start of line to cursor, 2: whole line). */
  private eraseLine(mode: number): void {
    const row = this.rows[this.row];
    if (row === undefined) return;
    if (mode === 0) this.cut(row, 0, this.col);
    else if (mode === 1) this.blank(row, Math.min(this.col + 1, row.text.length));
    else this.rows[this.row] = { text: "" };
  }

  /** Keeps only `start` … `end` of the row. */
  private cut(row: Row, start: number, end: number): void {
    row.text = row.text.slice(start, end);
    if (row.styles) row.styles = row.styles.slice(start, end);
  }

  /** Replaces the first `count` characters of the row with plain spaces. */
  private blank(row: Row, count: number): void {
    row.text = " ".repeat(count) + row.text.slice(count);
    if (row.styles) row.styles = new Array<number>(count).fill(PLAIN).concat(row.styles.slice(count));
  }

  private moveTo(row: number, col: number): void {
    this.row = Math.max(0, row);
    this.col = Math.max(0, col);
    this.clearOnWrite = false;
  }

  /** The row at the cursor; missing rows up to it are created empty. */
  private rowAtCursor(): Row {
    while (this.rows.length <= this.row) this.rows.push({ text: "" });
    return this.rows[this.row];
  }
}
