import { describe, it, expect } from "vitest";
import * as fs from "node:fs";
import * as path from "node:path";
import { renderSerialScreen } from "../../client/src/utils/serial-screen";
import { appendSerialText, EMPTY_SERIAL_LINES, type SerialLines } from "../../client/src/utils/serial-line-model";

/**
 * Feeds the chunks through what the serial monitor uses (line model, then screen model) and returns what the
 * user sees after each chunk.
 */
function simulateSerialOutput(chunks: string[]): { snapshots: string[] } {
  let model: SerialLines = EMPTY_SERIAL_LINES;
  const snapshots: string[] = [];
  for (const chunk of chunks) {
    model = appendSerialText(model, chunk);
    snapshots.push(renderSerialScreen(model.lines).map((line) => line.text).join("\n"));
  }
  return { snapshots };
}

describe("Control Characters Examples and Handling", () => {
  const examplesDir = path.join(
    __dirname,
    "../../tests/fixtures/examples/04-control-characters",
  );
  const screenPath = path.join(
    __dirname,
    "../../client/src/utils/serial-screen.ts",
  );
  const simulatorPath = path.join(
    __dirname,
    "../../client/src/pages/arduino-simulator.tsx",
  );

  it("examples should exist and contain control characters", () => {
    const files = fs.readdirSync(examplesDir);
    expect(files.length).toBeGreaterThanOrEqual(5);

    const expected = [
      "backspace.ino",
      "tab.ino",
      "clear_line.ino",
      "bell.ino",
      "formfeed_vtab.ino",
    ];
    expected.forEach((f) => expect(files).toContain(f));

    // Check each example contains at least one control char
    for (const f of expected) {
      const code = fs.readFileSync(path.join(examplesDir, f), "utf8");
      const hasControl =
        /\\b|\\t|\\x1b\[K|\\x07|\\f|\\v/.test(code) || /\x1b\[K/.test(code);
      expect(hasControl).toBe(true);
    }
  });

  it("Base64 roundtrip preserves control characters for examples", () => {
    const expected = [
      "backspace.ino",
      "tab.ino",
      "clear_line.ino",
      "bell.ino",
      "formfeed_vtab.ino",
    ];
    for (const f of expected) {
      const code = fs.readFileSync(path.join(examplesDir, f), "utf8");
      const b64 = Buffer.from(code, "utf8").toString("base64");
      const round = Buffer.from(b64, "base64").toString("utf8");
      expect(round).toBe(code);
    }
  });

  it("serial screen contains handlers for control chars", () => {
    const monitorCode = fs.readFileSync(screenPath, "utf8");
    // Backspace handling
    expect(monitorCode).toContain(String.raw`\b`);
    // Tab expansion
    expect(monitorCode).toContain(String.raw`\t`);
    // ESC[K clear-line handling – implemented via ESC_K template literal (e.g. `${ESC}[K`)
    expect(monitorCode).toContain("[K");
    // Bell marker
    expect(monitorCode.includes(String.raw`\x07`) || monitorCode.includes("␇")).toBe(
      true,
    );
    // Form feed / vertical tab
    expect(monitorCode.includes(String.raw`\f`) || monitorCode.includes(String.raw`\v`)).toBe(
      true,
    );
  });

  it(String.raw`simulator should preserve \r (regression guard)`, () => {
    const simCode = fs.readFileSync(simulatorPath, "utf8");
    const hookPath = path.join(__dirname, "../../client/src/hooks/use-websocket-handler.ts");
    const hookCode = fs.existsSync(hookPath) ? fs.readFileSync(hookPath, "utf8") : "";

    // Ensure we didn't accidentally reintroduce strip of CR
    // Check that carriage return is preserved (not stripped with replace)
    expect(simCode).not.toMatch(/replace\(\/\\r\//);
    // Serial data comes via serial_output (may live in the extracted hook after refactor)
    expect(simCode.includes("serial_output") || hookCode.includes("serial_output")).toBe(true);
  });

  describe(String.raw`backspace (\b) behavior`, () => {
    it("character X is displayed and stays until new input arrives", () => {
      const { snapshots } = simulateSerialOutput(["X"]);
      expect(snapshots).toEqual(["X"]);
    });

    it("backspace+Y replaces X with Y at same position", () => {
      const { snapshots } = simulateSerialOutput(["X", "\bY\n"]);
      expect(snapshots).toEqual(["X", "Y"]);
    });

    it("multiple backspaces remove multiple characters", () => {
      const { snapshots } = simulateSerialOutput(["ABC", "\b\b\bXYZ\n"]);
      expect(snapshots).toEqual(["ABC", "XYZ"]);
    });

    it("backspace at start of line does not crash", () => {
      const { snapshots } = simulateSerialOutput(["A", "\b\b\bX\n"]);
      expect(snapshots).toEqual(["A", "X"]);
    });

    it("real Arduino: separate print calls with backspace-only chunk", () => {
      // Serial.print("Counting: 1"); Serial.print("\b"); Serial.print("2"); Serial.print("\b"); Serial.print("3\n");
      const { snapshots } = simulateSerialOutput(["Counting: 1", "\b", "2", "\b", "3\n"]);
      expect(snapshots).toEqual(["Counting: 1", "Counting: ", "Counting: 2", "Counting: ", "Counting: 3"]);
    });
  });
});
