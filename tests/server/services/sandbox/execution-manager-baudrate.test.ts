import { describe, expect, it } from "vitest";
import { sketchSerialBaud } from "@shared/parser-patterns";

// The host mock reads the baud rate with sketchSerialBaud (execution-manager.ts initializeRunState),
// the same function the client and the parser checks use.
describe("host mock baud rate", () => {
  it("ignores a Serial.begin inside a comment", () => {
    expect(sketchSerialBaud("// Serial.begin(300);\nvoid setup() { Serial.begin(115200); }")).toBe(115200);
    expect(sketchSerialBaud("/* Serial.begin(300); */ void setup() {}")).toBeUndefined();
  });

  it("reads a literal rate and gives no rate for a constant", () => {
    expect(sketchSerialBaud("void setup() { Serial.begin(19200); }")).toBe(19200);
    expect(sketchSerialBaud("void setup() { Serial.begin(BAUD); }")).toBeUndefined();
  });
});
