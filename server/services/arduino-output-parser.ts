// arduino-output-parser.ts
// Pure parsing logic for Arduino C++ mock output

import { Logger } from "@shared/logger";
import type { IOPinRecord } from "@shared/schema";

const logger = new Logger("ArduinoOutputParser");

/**
 * Parsed stderr output types (discriminated union for type safety)
 */
export type ParsedStderrOutput =
  | { type: "serial_event"; timestamp: number; data: string }
  | { type: "registry_start" }
  | { type: "registry_end" }
  | {
      type: "registry_pin";
      pinRecord: IOPinRecord;
    }
  | { type: "pin_mode"; pin: number; mode: number }
  | { type: "pin_value"; pin: number; value: number }
  | { type: "pin_pwm"; pin: number; value: number }
  | { type: "time_frozen"; pause: number }
  | { type: "debug_marker"; marker: string }
  | { type: "text"; line: string }
  | { type: "ignored" };

/**
 * ArduinoOutputParser - Stateless parser for Arduino mock output
 * 
 * Responsibilities:
 * - Parse stderr lines from C++ Arduino mock
 * - Extract structured data (serial events, pin states, registry)
 * - No side effects - pure functions only
 */
export class ArduinoOutputParser {
  private static readonly PATTERNS = {
    serialEvent: /\[\[SERIAL_EVENT:(\d+):([A-Za-z0-9+/=]+)\]\]/,
    registryStart: /\[\[IO_REGISTRY_START\]\]/,
    registryEnd: /\[\[IO_REGISTRY_END\]\]/,
    registryPin: /\[\[IO_PIN:([^:]+):([01]):(\d+):(\d+):?([^[\]]*)]\]/,  // NOSONAR S5843
    pinMode: /\[\[PIN_MODE:(\d+):(\d+)\]\]/,
    pinValue: /\[\[PIN_VALUE:(\d+):(\d+)\]\]/,
    pinPwm: /\[\[PIN_PWM:(\d+):(\d+)\]\]/,
    // Debug markers - should be ignored
    digitalRead: /\[\[DREAD:(\d+):(\d+)\]\]/,
    pinSet: /\[\[PIN_SET:(\d+):(\d+)\]\]/,
    stdinRecv: /\[\[STDIN_RECV:([^\]]+)\]\]/, // NOSONAR S5843
    // Pause/resume acknowledgements: [[TIME_FROZEN:<pause>:<ms>]] / [[TIME_RESUMED:<pause>:<ms>]]
    timeFrozen: /\[\[TIME_FROZEN:(\d+):\d+\]\]/,
    timeResumed: /\[\[TIME_RESUMED:\d+:\d+\]\]/,
  };

  /**
   * Parse a single stderr line from Arduino mock process
   * Priority order: registry markers > pin states > serial events > text
   * 
   * @param line - Raw stderr line
   * @param processStartTime - Server timestamp when process started (for serial event timestamps)
   * @returns Structured ParsedStderrOutput object
   */
  parseStderrLine(
    line: string,
    processStartTime: number | null,
  ): ParsedStderrOutput {
    return (
      this.parseRegistryLine(line) ??
      this.parsePinState(line) ??
      this.parseTimeFrozen(line) ??
      this.parseSerialEventLine(line, processStartTime) ??
      this.parseIgnoredLine(line) ?? { type: "text", line } // Regular text (error/warning message)
    );
  }

  /** Priority 1 and 2: registry markers (start/end), then registry pin data. */
  private parseRegistryLine(line: string): ParsedStderrOutput | null {
    if (ArduinoOutputParser.PATTERNS.registryStart.test(line)) {
      return { type: "registry_start" };
    }
    if (ArduinoOutputParser.PATTERNS.registryEnd.test(line)) {
      return { type: "registry_end" };
    }
    const match = ArduinoOutputParser.PATTERNS.registryPin.exec(line);
    const pinRecord = match ? this.parseRegistryPin(match) : null;
    return pinRecord ? { type: "registry_pin", pinRecord } : null;
  }

  /** Priority 3: pin state changes (mode, digital value, PWM value). */
  private parsePinState(line: string): ParsedStderrOutput | null {
    const { pinMode, pinValue, pinPwm } = ArduinoOutputParser.PATTERNS;

    const pinModeMatch = pinMode.exec(line);
    if (pinModeMatch) {
      return {
        type: "pin_mode",
        pin: Number.parseInt(pinModeMatch[1]),
        mode: Number.parseInt(pinModeMatch[2]),
      };
    }

    const pinValueMatch = pinValue.exec(line);
    if (pinValueMatch) {
      return {
        type: "pin_value",
        pin: Number.parseInt(pinValueMatch[1]),
        value: Number.parseInt(pinValueMatch[2]),
      };
    }

    const pinPwmMatch = pinPwm.exec(line);
    if (pinPwmMatch) {
      return {
        type: "pin_pwm",
        pin: Number.parseInt(pinPwmMatch[1]),
        value: Number.parseInt(pinPwmMatch[2]),
      };
    }

    return null;
  }

  /** The runner stops the process for a pause only after this acknowledgement. */
  private parseTimeFrozen(line: string): ParsedStderrOutput | null {
    const match = ArduinoOutputParser.PATTERNS.timeFrozen.exec(line);
    return match ? { type: "time_frozen", pause: Number.parseInt(match[1]) } : null;
  }

  /** Priority 4: serial events; an undecodable event falls through to the later priorities. */
  private parseSerialEventLine(line: string, processStartTime: number | null): ParsedStderrOutput | null {
    const match = ArduinoOutputParser.PATTERNS.serialEvent.exec(line);
    return match ? this.parseSerialEvent(match[1], match[2], processStartTime) : null;
  }

  /** Priority 5 and 6: debug markers and fragments of interrupted protocol messages. */
  private parseIgnoredLine(line: string): ParsedStderrOutput | null {
    if (this.isDebugMarker(line)) return { type: "ignored" };
    if (this.isProtocolFragment(line)) {
      logger.debug("Ignoring partial simulator protocol fragment");
      return { type: "ignored" };
    }
    return null;
  }

  private isDebugMarker(line: string): boolean {
    const { digitalRead, pinSet, stdinRecv, timeResumed } = ArduinoOutputParser.PATTERNS;
    return [digitalRead, pinSet, stdinRecv, timeResumed].some((marker) => marker.test(line));
  }

  /**
   * Protocol fragments come from interrupted writes during SIGSTOP/SIGCONT
   * or from thread-interleaved stderr output before the cerrMutex fix.
   * These occur when C++ is mid-write of a [[...]] message when SIGSTOP arrives,
   * or when two threads wrote to stderr concurrently without proper locking.
   * After SIGCONT, the rest of the message (e.g., "]]") arrives as a separate chunk.
   *
   * Patterns to catch:
   *   "]]"                           standalone closing brackets
   *   "[["                           standalone opening brackets
   *   "[[SERIAL_EVENT:" (no "]]")    partial protocol header
   *   "4579:WzAw...Cg==]]"           tail of a split SERIAL_EVENT (timestamp:base64]])
   *   "WzAwMDAwMl0g...Cg==]]"        base64 tail + closing brackets
   */
  private isProtocolFragment(line: string): boolean {
    return (
      line === "]]" ||
      line === "[[" ||
      (/^\[\[.{0,50}$/.test(line) && !line.includes("]]")) ||  // Partial [[... without closing
      /^[A-Za-z0-9+/=:]+\]\]$/.test(line) ||                // timestamp:base64 tail + ]]
      /^\d+:[A-Za-z0-9+/=]+/.test(line)                        // timestamp:base64 (no brackets)
    );
  }

  /**
   * Parse serial event from base64 encoded data
   * 
   * @param timestampStr - Raw timestamp string (millis since process start)
   * @param base64Data - Base64 encoded serial data
   * @param processStartTime - Server-side process start timestamp
   * @returns Parsed serial event or null on error
   */
  private parseSerialEvent(
    timestampStr: string,
    base64Data: string,
    processStartTime: number | null,
  ): ParsedStderrOutput | null {
    try {
      const ts = Number.parseInt(timestampStr, 10);
      const buf = Buffer.from(base64Data, "base64");
      const decoded = buf.toString("utf8");

      return {
        type: "serial_event",
        timestamp: (processStartTime || Date.now()) + ts,
        data: decoded,
      };
    } catch (e) {
      logger.warn(
        `Failed to parse SERIAL_EVENT: ${e instanceof Error ? e.message : String(e)}`,
      );
      return null;
    }
  }

  /**
   * Parse I/O registry pin definition
   * Format: [[IO_PIN:pin:defined:line:pinMode:operations]]
   * 
   * @param match - Regex match array from registryPin pattern
   * @returns IOPinRecord or null on error
   */
  private parseRegistryPin(match: RegExpMatchArray): IOPinRecord | null {
    try {
      const pin = match[1];
      const defined = match[2] === "1";
      const definedLine = Number.parseInt(match[3]);
      const pinModeParsed = Number.parseInt(match[4]);
      const operationsStr = match[5];

      const usedAt: Array<{ line: number; operation: string }> = [];
      if (operationsStr) {
        // Parse operations: "pinMode:1@0:digitalWrite@5" -> extract operation@line pairs
        const opMatches = operationsStr.match(/([^:@]+(?::\d+)?@\d+)/g); // NOSONAR S5843
        if (opMatches) {
          opMatches.forEach((opMatch) => {
            if (opMatch && !opMatch.startsWith("_count")) {
              // Skip metadata like _count
              const atIndex = opMatch.lastIndexOf("@");
              if (atIndex > 0) {
                const operation = opMatch.slice(0, Math.max(0, atIndex));
                const lineStr = opMatch.slice(Math.max(0, atIndex + 1));
                usedAt.push({
                  line: Number.parseInt(lineStr) || 0,
                  operation,
                });
              }
            }
          });
        }
      }

      return {
        pin,
        defined,
        pinMode: pinModeParsed,
        definedAt: defined ? { line: definedLine } : undefined,
        usedAt,
      };
    } catch (e) {
      logger.warn(
        `Failed to parse registry pin: ${e instanceof Error ? e.message : String(e)}`,
      );
      return null;
    }
  }
}
