import { describe, expect, it } from "vitest";
import {
  safeErrorLogMetadata,
  safeErrorStackFrames,
} from "../../../server/services/safe-error-log-metadata";

describe("safeErrorLogMetadata", () => {
  it("reports the error name and message size, never the message text", () => {
    const result = safeErrorLogMetadata(new TypeError("secret token abc"));

    expect(result).toBe("TypeError, 16 diagnostic bytes");
    expect(result).not.toContain("secret");
  });

  it("adds a string code from system errors", () => {
    const error = Object.assign(new Error("open /home/user/x"), { code: "ENOENT" });

    expect(safeErrorLogMetadata(error)).toBe("Error code=ENOENT, 17 diagnostic bytes");
  });

  it("ignores a code that is not a string", () => {
    const error = Object.assign(new Error("x"), { code: 42 });

    expect(safeErrorLogMetadata(error)).toBe("Error, 1 diagnostic bytes");
  });

  it("counts bytes, not characters, of a thrown string", () => {
    expect(safeErrorLogMetadata("päss")).toBe("string, 5 diagnostic bytes");
  });

  it("reports only the type of other thrown values", () => {
    expect(safeErrorLogMetadata({ password: "x" })).toBe("object, 0 diagnostic bytes");
    expect(safeErrorLogMetadata(undefined)).toBe("undefined, 0 diagnostic bytes");
  });
});

describe("safeErrorStackFrames", () => {
  it("drops the message line and keeps at most five frames", () => {
    const error = new Error("secret message");
    error.stack = ["Error: secret message", ...Array.from({ length: 8 }, (_, i) => `    at f${i}`)].join("\n");

    const frames = safeErrorStackFrames(error);

    expect(frames).not.toContain("secret");
    expect(frames.split("\n")).toEqual(["    at f0", "    at f1", "    at f2", "    at f3", "    at f4"]);
  });

  it("returns an empty string without an error stack", () => {
    const error = new Error("x");
    error.stack = undefined;

    expect(safeErrorStackFrames(error)).toBe("");
    expect(safeErrorStackFrames("not an error")).toBe("");
  });
});
