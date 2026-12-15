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
 * - CSI `ESC[…X`: cursor `A B C D G H f`, erase `J K`, save/restore `s u`. Colors (`m`), private modes
 *   (`ESC[?25l`) and every other sequence are removed. An `ESC` followed by another character drops both.
 * Other control characters are not shown. An unfinished sequence at the end of the text waits for the rest.
 */

const ESC = "\x1b";
const TAB_SPACES = "    ";
const CSI_FINAL_MIN = 0x40;
const CSI_FINAL_MAX = 0x7e;

/** Renders `output` (the serial text as lines, see serial-line-model) as the lines of the screen. */
export function renderSerialScreen(output: readonly OutputLine[]): string[] {
  const screen = new SerialScreen();
  for (const line of output) {
    screen.write(line.text);
    if (line.complete) screen.lineFeed();
  }
  return screen.lines;
}

class SerialScreen {
  readonly lines: string[] = [];
  private row = 0;
  private col = 0;
  private savedRow = 0;
  private savedCol = 0;
  /** Set by `\r`: the line is cleared when text is written before the cursor moves elsewhere. */
  private clearOnWrite = false;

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

  /** Overwrites the line at the cursor with `run` and moves the cursor behind it. */
  private print(run: string): void {
    if (run.length === 0) return;
    const line = this.lineAtCursor();
    const before = this.clearOnWrite ? "" : line.slice(0, this.col);
    const after = this.clearOnWrite ? "" : line.slice(this.col + run.length);
    this.lines[this.row] = before.padEnd(this.col, " ") + run + after;
    this.col += run.length;
    this.clearOnWrite = false;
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
    const line = this.lines[this.row];
    if (line !== undefined && this.col >= line.length) this.lines[this.row] = line.slice(0, this.col - 1);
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
    const numbers = params.split(";").map((part) => Number.parseInt(part, 10) || 0);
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
        break; // colors and everything else: removed
    }
  }

  /** `ESC[J` (0: cursor to end, 1: start to cursor, 2/3: all; all also moves the cursor to the top left). */
  private eraseScreen(mode: number): void {
    if (mode === 0) {
      this.lines.length = Math.min(this.lines.length, this.row + 1);
      this.eraseLine(0);
    } else if (mode === 1) {
      for (let row = 0; row < Math.min(this.row, this.lines.length); row++) this.lines[row] = "";
      this.eraseLine(1);
    } else {
      this.lines.length = 0;
      this.moveTo(0, 0);
    }
  }

  /** `ESC[K` (0: cursor to end of line, 1: start of line to cursor, 2: whole line). */
  private eraseLine(mode: number): void {
    const line = this.lines[this.row];
    if (line === undefined) return;
    if (mode === 0) this.lines[this.row] = line.slice(0, this.col);
    else if (mode === 1) this.lines[this.row] = " ".repeat(Math.min(this.col + 1, line.length)) + line.slice(this.col + 1);
    else this.lines[this.row] = "";
  }

  private moveTo(row: number, col: number): void {
    this.row = Math.max(0, row);
    this.col = Math.max(0, col);
    this.clearOnWrite = false;
  }

  /** The line at the cursor; missing lines up to it are created empty. */
  private lineAtCursor(): string {
    while (this.lines.length <= this.row) this.lines.push("");
    return this.lines[this.row];
  }
}
