import { describe, it, expect } from "vitest";
import { renderSerialScreen, serialStyleCss, type SerialScreenLine } from "@/utils/serial-screen";
import { appendSerialText, EMPTY_SERIAL_LINES, type SerialLines } from "@/utils/serial-line-model";

/** Feeds the chunks through the real line model, as the serial hook does, and renders the screen. */
function linesOf(...chunks: string[]): SerialScreenLine[] {
  let model: SerialLines = EMPTY_SERIAL_LINES;
  for (const chunk of chunks) model = appendSerialText(model, chunk);
  return renderSerialScreen(model.lines);
}

/** The text of the screen's lines. */
function screenOf(...chunks: string[]): string[] {
  return linesOf(...chunks).map((line) => line.text);
}

/** The spans of one line as [text, style] pairs. */
function spansOf(...chunks: string[]): Array<[string, object]> {
  const line = linesOf(...chunks).at(-1);
  return (line?.spans ?? [{ text: line?.text ?? "", style: {} }]).map((span) => [span.text, span.style]);
}

/** The screen after each chunk. */
function snapshots(...chunks: string[]): string[][] {
  return chunks.map((_, index) => screenOf(...chunks.slice(0, index + 1)));
}

const ESC = "\x1b";

describe("renderSerialScreen: plain text", () => {
  it("shows nothing for no output", () => {
    expect(renderSerialScreen([])).toEqual([]);
  });

  it("shows lines and the line still being written", () => {
    expect(screenOf("Line 1\nLine 2\nhalf")).toEqual(["Line 1", "Line 2", "half"]);
  });

  it("keeps empty lines between text, but not a trailing line break", () => {
    expect(screenOf("A\n\nB\n")).toEqual(["A", "", "B"]);
  });

  it("expands tabs to four spaces and hides the bell", () => {
    expect(screenOf("A\tB\n", "Bell\x07End\n")).toEqual(["A    B", "BellEnd"]);
  });

  it("starts a new line for form feed and vertical tab", () => {
    expect(screenOf("Line1\fLine2\vLine3")).toEqual(["Line1", "Line2", "Line3"]);
  });

  it("hides other control characters", () => {
    expect(screenOf("A\x00B\x7fC")).toEqual(["ABC"]);
  });
});

describe("renderSerialScreen: backspace and carriage return", () => {
  it("replaces the last character across separate prints", () => {
    expect(snapshots("Counting: 1", "\b2", "\b3", "\b4")).toEqual([
      ["Counting: 1"],
      ["Counting: 2"],
      ["Counting: 3"],
      ["Counting: 4"],
    ]);
  });

  it("applies backspaces that arrive batched in one chunk", () => {
    expect(screenOf("Counting: 1", "\b2", "\b3\b4")).toEqual(["Counting: 4"]);
  });

  it("removes the character even when the backspace arrives alone", () => {
    expect(snapshots("Counting: 1", "\b", "2")).toEqual([["Counting: 1"], ["Counting: "], ["Counting: 2"]]);
  });

  it("handles several backspaces, also more than characters", () => {
    expect(screenOf("ABC\b\bXY")).toEqual(["AXY"]);
    expect(screenOf("ABC", "\b\b\bXYZ")).toEqual(["XYZ"]);
    expect(screenOf("A", "\b\b\bX")).toEqual(["X"]);
    expect(screenOf("ABC", "\bX\bY")).toEqual(["ABY"]);
  });

  it("does not go back into the previous line", () => {
    expect(screenOf("A\n", "\bB")).toEqual(["A", "B"]);
  });

  it("moves only the cursor when it is inside the line", () => {
    expect(screenOf("ABCD", `${ESC}[2D`, "\bX")).toEqual(["AXCD"]);
  });

  it("clears the line when text follows a carriage return", () => {
    expect(screenOf("Hello\rWorld")).toEqual(["World"]);
    expect(screenOf("100%\r5%")).toEqual(["5%"]);
  });

  it("keeps the line while nothing follows the carriage return", () => {
    expect(screenOf("Progress\r")).toEqual(["Progress"]);
    expect(screenOf("Progress\r\n", "next")).toEqual(["Progress", "next"]);
  });
});

describe("renderSerialScreen: ANSI sequences", () => {
  it("removes the color sequences from the text and private modes", () => {
    expect(screenOf(`${ESC}[31mRed Text${ESC}[0m`, `${ESC}[?25l`)).toEqual(["Red Text"]);
  });

  it("removes unknown sequences instead of showing them", () => {
    expect(screenOf(`A${ESC}[5nB${ESC}7C${ESC}[1;2;3xD`)).toEqual(["ABCD"]);
  });

  it("clears the screen and starts at the top left", () => {
    expect(screenOf("Line 1\nLine 2\n", `${ESC}[2JCleared`)).toEqual(["Cleared"]);
    expect(screenOf("Line 1\n", `${ESC}[2J${ESC}[H`, "After clear\n")).toEqual(["After clear"]);
  });

  it("redraws in place after ESC[H instead of scrolling", () => {
    const frame = (n: number) => `${ESC}[Hframe ${n}\nrow ${n}\n`;
    expect(screenOf(`${ESC}[2J`, frame(1), frame(2), frame(3))).toEqual(["frame 3", "row 3"]);
  });

  it("redraws in place without a clear screen before the first frame", () => {
    expect(screenOf(`${ESC}[HA\nB\n`, `${ESC}[HC\nD\n`)).toEqual(["C", "D"]);
  });

  it("leaves the rest of a longer old line, like a terminal, unless ESC[K clears it", () => {
    expect(screenOf("Value: 100\n", `${ESC}[HValue: 5\n`)).toEqual(["Value: 500"]);
    expect(screenOf("Value: 100\n", `${ESC}[HValue: 5${ESC}[K\n`)).toEqual(["Value: 5"]);
  });

  it("positions the cursor with ESC[row;colH and pads with spaces", () => {
    expect(screenOf(`${ESC}[3;5HX`)).toEqual(["", "", "    X"]);
    expect(screenOf(`AAAA\nBBBB\n${ESC}[1;2fX`)).toEqual(["AXAA", "BBBB"]);
  });

  it("moves the cursor up, down, right, left and to a column", () => {
    expect(screenOf(`AAAA\nBBBB\n${ESC}[2AX${ESC}[BY${ESC}[CZ${ESC}[3DW${ESC}[4GV`)).toEqual(["XAAA", "BWBV"]);
  });

  it("does not move above the first line or left of the first column", () => {
    expect(screenOf(`AB${ESC}[9A${ESC}[9DX`)).toEqual(["XB"]);
  });

  it("erases parts of the line with ESC[K", () => {
    expect(screenOf(`Text${ESC}[KAfter`)).toEqual(["TextAfter"]);
    expect(screenOf(`ABCDEF${ESC}[4G${ESC}[K`)).toEqual(["ABC"]);
    expect(screenOf(`ABCDEF${ESC}[3G${ESC}[1K`)).toEqual(["   DEF"]);
    expect(screenOf(`ABCDEF${ESC}[2KX`)).toEqual(["      X"]);
  });

  it("erases parts of the screen with ESC[J", () => {
    expect(screenOf(`AAA\nBBB\nCCC\n${ESC}[2;2H${ESC}[J`)).toEqual(["AAA", "B"]);
    expect(screenOf(`AAA\nBBB\nCCC\n${ESC}[2;2H${ESC}[1J`)).toEqual(["", "  B", "CCC"]);
  });

  it("saves and restores the cursor", () => {
    expect(screenOf(`AB${ESC}[s\nCD${ESC}[uX`)).toEqual(["ABX", "CD"]);
  });

  it("waits for the rest of a sequence that is split across prints", () => {
    expect(snapshots("A\nB\n", `${ESC}[`, "H", "X")).toEqual([
      ["A", "B"],
      ["A", "B"],
      ["A", "B"],
      ["X", "B"],
    ]);
  });

  it("drops a lone ESC at the end of the text", () => {
    expect(screenOf(`A${ESC}`)).toEqual(["A"]);
  });
});

describe("renderSerialScreen: animation", () => {
  /** A frame of the kind an ASCII animation prints: home, then every row with println. */
  function frame(index: number, width: number, height: number): string {
    let text = `${ESC}[H`;
    for (let row = 0; row < height; row++) text += `${String(index % 10).repeat(width)}\n`;
    return `${text}Frame ${index}\n`;
  }

  it("shows only the latest frame after many frames", () => {
    const chunks = [`${ESC}[2J`];
    for (let index = 0; index < 40; index++) chunks.push(frame(index, 50, 25));
    const screen = screenOf(...chunks);
    expect(screen).toHaveLength(26);
    expect(screen[0]).toBe("9".repeat(50));
    expect(screen[25]).toBe("Frame 39");
  });

  it("still redraws in place once the clear screen was trimmed off the kept text", () => {
    const chunks = [`${ESC}[2J`];
    for (let index = 0; index < 60; index++) chunks.push(frame(index, 50, 25)); // ~80 KB: the start is cut
    const screen = screenOf(...chunks);
    expect(screen).toHaveLength(26);
    expect(screen[25]).toBe("Frame 59");
  });
});

describe("renderSerialScreen: colors and text attributes", () => {
  it("has no spans while no text has a style", () => {
    expect(linesOf("plain", `${ESC}[0m text`)[0].spans).toBeUndefined();
    expect(linesOf(`${ESC}[31m${ESC}[0mplain`)[0].spans).toBeUndefined();
  });

  it("colors text with the 16 colors, foreground and background", () => {
    expect(spansOf(`A${ESC}[31mB${ESC}[0mC`)).toEqual([["A", {}], ["B", { fg: 1 }], ["C", {}]]);
    expect(spansOf(`${ESC}[92;44mX${ESC}[39mY${ESC}[49mZ`)).toEqual([
      ["X", { fg: 10, bg: 4 }],
      ["Y", { fg: undefined, bg: 4 }],
      ["Z", { fg: undefined, bg: undefined }],
    ]);
    expect(spansOf(`${ESC}[107mW`)).toEqual([["W", { bg: 15 }]]);
  });

  it("treats ESC[m like ESC[0m", () => {
    expect(spansOf(`${ESC}[31mA${ESC}[mB`)).toEqual([["A", { fg: 1 }], ["B", {}]]);
  });

  it("keeps the style across prints and lines until it is reset", () => {
    expect(linesOf(`${ESC}[33m`, "warn\n", "still\n", `${ESC}[0mok`).map((line) => line.spans?.length ?? 0)).toEqual([1, 1, 0]);
  });

  it("supports 256 colors and RGB", () => {
    expect(spansOf(`${ESC}[38;5;9mA${ESC}[38;5;196mB${ESC}[48;5;232mC${ESC}[38;5;255mD`)).toEqual([
      ["A", { fg: 9 }],
      ["B", { fg: "#ff0000" }],
      ["C", { fg: "#ff0000", bg: "#080808" }],
      ["D", { fg: "#eeeeee", bg: "#080808" }],
    ]);
    expect(spansOf(`${ESC}[38;5;16mE${ESC}[38;5;110mF`)).toEqual([["E", { fg: "#000000" }], ["F", { fg: "#87afd7" }]]);
    expect(spansOf(`${ESC}[38;2;255;128;0;1mG`)).toEqual([["G", { fg: "#ff8000", bold: true }]]);
  });

  it("ignores broken extended colors", () => {
    expect(spansOf(`${ESC}[38;5;300mA${ESC}[38;2;1;2mB${ESC}[38;7mC`)).toEqual([["ABC", {}]]);
  });

  it("switches text attributes on and off", () => {
    expect(spansOf(`${ESC}[1mA${ESC}[2mB${ESC}[22;3;4mC${ESC}[23;24;7;9mD${ESC}[27;29mE`)).toEqual([
      ["A", { bold: true, dim: undefined }],
      ["B", { bold: undefined, dim: true }],
      ["C", { bold: undefined, dim: undefined, italic: true, underline: true }],
      ["D", { bold: undefined, dim: undefined, italic: undefined, underline: undefined, inverse: true, strike: true }],
      ["E", { bold: undefined, dim: undefined, italic: undefined, underline: undefined, inverse: undefined, strike: undefined }],
    ]);
  });

  it("overwrites the style together with the text when redrawing in place", () => {
    expect(spansOf(`${ESC}[31mAAAA${ESC}[0m`, `${ESC}[1;2H${ESC}[32mB`)).toEqual([["A", { fg: 1 }], ["B", { fg: 2 }], ["AA", { fg: 1 }]]);
  });

  it("leaves padded and erased cells plain", () => {
    expect(spansOf(`${ESC}[31m${ESC}[1;3HX`)).toEqual([["  ", {}], ["X", { fg: 1 }]]);
    expect(spansOf(`${ESC}[31mABCD${ESC}[3G${ESC}[1K`)).toEqual([["   ", {}], ["D", { fg: 1 }]]);
    expect(spansOf(`${ESC}[31mABCD${ESC}[3G${ESC}[K`)).toEqual([["AB", { fg: 1 }]]);
    expect(spansOf(`${ESC}[31mABC${ESC}[0m\b`)).toEqual([["AB", { fg: 1 }]]);
  });

  it("drops the style of a line that is replaced after a carriage return", () => {
    expect(linesOf(`${ESC}[31mred${ESC}[0m\rplain`)[0]).toEqual({ text: "plain" });
  });
});

describe("serialStyleCss", () => {
  it("maps the 16 colors to theme variables and RGB to itself", () => {
    expect(serialStyleCss({ fg: 1, bg: "#102030" })).toEqual({ color: "var(--ansi-1)", backgroundColor: "#102030" });
  });

  it("swaps foreground and background for inverse, also with default colors", () => {
    expect(serialStyleCss({ fg: 2, inverse: true })).toEqual({ color: "var(--background)", backgroundColor: "var(--ansi-2)" });
    expect(serialStyleCss({ bg: 4, inverse: true })).toEqual({ color: "var(--ansi-4)", backgroundColor: "var(--foreground)" });
  });

  it("maps the text attributes", () => {
    expect(serialStyleCss({ bold: true, dim: true, italic: true, underline: true, strike: true })).toEqual({
      fontWeight: "bold",
      opacity: "0.6",
      fontStyle: "italic",
      textDecoration: "underline line-through",
    });
    expect(serialStyleCss({ strike: true })).toEqual({ textDecoration: "line-through" });
    expect(serialStyleCss({})).toEqual({});
  });
});
