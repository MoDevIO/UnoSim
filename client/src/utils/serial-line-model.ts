import type { OutputLine } from "@shared/schema";
import { SERIAL_TEXT_KEEP_CHARS, SERIAL_TEXT_SLACK_CHARS } from "./serial-text-limit";

/**
 * The serial text of one port as lines: every line but the last is complete (it ended with `\n`), the last one
 * is still being written. `chars` is the length of the text the lines stand for (the lines joined by `\n`).
 * New text touches the last line and appends after it; the lines before keep their identity, so what the
 * monitor and the plotter cached for them stays valid.
 */
export interface SerialLines {
  readonly lines: readonly OutputLine[];
  readonly chars: number;
}

export const EMPTY_SERIAL_LINES: SerialLines = { lines: [], chars: 0 };

/** Appends `text` the way `limitSerialText(previousText + text)` followed by a split on `\n` would, without splitting the old text. */
export function appendSerialText(previous: SerialLines, text: string): SerialLines {
  if (text.length === 0) return previous;
  const parts = text.split("\n");
  const lines = previous.lines.slice();
  const last = lines.pop();
  lines.push({ text: (last?.text ?? "") + parts[0], complete: parts.length > 1 });
  for (let index = 1; index < parts.length; index++) {
    lines.push({ text: parts[index], complete: index < parts.length - 1 });
  }
  return trimSerialLines({ lines, chars: previous.chars + text.length });
}

/**
 * Like `appendSerialText`, but a text that is not on a line of its own yet starts one: system messages must
 * not continue a half-written serial line.
 */
export function appendSerialTextOnNewLine(previous: SerialLines, text: string): SerialLines {
  const last = previous.lines.at(-1);
  return appendSerialText(previous, last && last.text.length > 0 ? `\n${text}` : text);
}

/** The text the lines stand for. Used for the hook's `renderedSerialText`, not on the hot path. */
export function serialLinesText(model: SerialLines): string {
  return model.lines.map((line) => line.text).join("\n");
}

/**
 * Keeps the last `SERIAL_TEXT_KEEP_CHARS` characters once the text is `SLACK` longer than that, starting at the
 * beginning of a line (the same cut as `limitSerialText`).
 */
function trimSerialLines(model: SerialLines): SerialLines {
  if (model.chars <= SERIAL_TEXT_KEEP_CHARS + SERIAL_TEXT_SLACK_CHARS) return model;
  const cut = model.chars - SERIAL_TEXT_KEEP_CHARS;
  let lineStart = 0;
  for (let index = 0; index < model.lines.length; index++) {
    const line = model.lines[index];
    const lineEnd = lineStart + line.text.length; // index of the line's newline
    if (cut <= lineEnd) {
      if (index === model.lines.length - 1) {
        // No line break after the cut: only the end of the last line is kept.
        const tail = line.text.slice(-SERIAL_TEXT_KEEP_CHARS);
        return { lines: [{ text: tail, complete: line.complete }], chars: tail.length };
      }
      const keptFrom = lineEnd + 1;
      return { lines: model.lines.slice(index + 1), chars: model.chars - keptFrom };
    }
    lineStart = lineEnd + 1;
  }
  return model;
}
