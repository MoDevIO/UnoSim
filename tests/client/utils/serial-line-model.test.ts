import { describe, expect, it, vi } from "vitest";
import type { OutputLine } from "@shared/schema";
import {
  EMPTY_SERIAL_LINES,
  appendSerialText,
  appendSerialTextOnNewLine,
  serialLinesText,
  type SerialLines,
} from "@/utils/serial-line-model";
import { limitSerialText } from "@/utils/serial-text-limit";

/** What the hook did before: keep the text, limit it, split all of it. */
function splitLines(text: string): OutputLine[] {
  if (!text) return [];
  const lines = text.split("\n");
  return lines.map((line, index) => ({ text: line, complete: index < lines.length - 1 }));
}

function appendAll(chunks: readonly string[]): SerialLines {
  let model = EMPTY_SERIAL_LINES;
  for (const chunk of chunks) model = appendSerialText(model, chunk);
  return model;
}

describe("serial line model", () => {
  it("gives the lines the old split gave", () => {
    for (const text of ["", "a", "a\n", "a\nb", "\n", "\n\nx", "one\ntwo\nthree\n"]) {
      const model = appendSerialText(EMPTY_SERIAL_LINES, text);
      expect(model.lines).toEqual(splitLines(text));
    }
  });

  it("extends the last line and keeps the lines before it", () => {
    const first = appendAll(["abc\nde"]);
    const second = appendSerialText(first, "f\ngh");
    expect(second.lines.map((line) => line.text)).toEqual(["abc", "def", "gh"]);
    expect(second.lines[0]).toBe(first.lines[0]);
    expect(second.lines.map((line) => line.complete)).toEqual([true, true, false]);
  });

  it("matches the old text-and-split result across the trim limit", () => {
    const chunks: string[] = [];
    for (let index = 0; index < 3000; index++) chunks.push(`line number ${index}\n`);
    chunks.push("partial");
    for (let index = 0; index < 800; index++) chunks.push("x");

    let text = "";
    let model = EMPTY_SERIAL_LINES;
    chunks.forEach((chunk, step) => {
      text = limitSerialText(text + chunk);
      model = appendSerialText(model, chunk);
      // Comparing every step is quadratic; every 50th step and the end still cross the trim limit.
      if (step % 50 === 0 || step === chunks.length - 1) {
        expect(model.lines).toEqual(splitLines(text));
        expect(model.chars).toBe(text.length);
      }
    });
    expect(model.chars).toBeLessThan(50_000);
  });

  it("matches the old result when a single line outgrows the limit", () => {
    let text = "";
    let model = EMPTY_SERIAL_LINES;
    for (let index = 0; index < 60; index++) {
      const chunk = "y".repeat(1_000);
      text = limitSerialText(text + chunk);
      model = appendSerialText(model, chunk);
    }
    expect(model.lines).toEqual(splitLines(text));
  });

  it("a buffer of 40,000 characters plus one character does not split the buffer", () => {
    const buffer = appendAll(Array.from({ length: 4000 }, (_, index) => `row ${String(index).padStart(5, "0")}\n`));
    expect(buffer.chars).toBeGreaterThanOrEqual(40_000);
    const bufferText = serialLinesText(buffer);
    const split = vi.spyOn(String.prototype, "split");
    const next = appendSerialText(buffer, "z");
    const splitLongText = split.mock.contexts.filter((context) => String(context).length > 100);
    split.mockRestore();

    expect(splitLongText).toHaveLength(0);
    expect(serialLinesText(next)).toBe(`${bufferText}z`);
  });

  it("starts a system message on a new line only after unfinished text", () => {
    const unfinished = appendAll(["half"]);
    expect(appendSerialTextOnNewLine(unfinished, "--- paused ---\n").lines.map((line) => line.text)).toEqual(["half", "--- paused ---", ""]);
    const finished = appendAll(["done\n"]);
    expect(appendSerialTextOnNewLine(finished, "note\n").lines.map((line) => line.text)).toEqual(["done", "note", ""]);
    expect(appendSerialTextOnNewLine(EMPTY_SERIAL_LINES, "first").lines.map((line) => line.text)).toEqual(["first"]);
  });
});
