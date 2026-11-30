import { describe, expect, it } from "vitest";
import type { ResolvedLibrary } from "@shared/libraries";
import type { CompilationResult } from "../../../server/services/arduino-compiler";
import { CompilationCache, compileCacheKey } from "../../../server/services/compilation-cache";

const library = (name: string, version = "1.0.0", sha256 = `sha-${name}`): ResolvedLibrary => ({ name, version, sha256, dir: `/libs/${name}` });
const entry = (output: string) => ({
  result: { success: true, output, errors: [], arduinoCliStatus: "success" } as CompilationResult,
  timestamp: 0,
});

describe("compileCacheKey", () => {
  it("is the same for the same request and a hex SHA-256", () => {
    const key = compileCacheKey("void setup() {}", [{ name: "a.h", content: "x" }], { fqbn: "arduino:avr:uno" });

    expect(key).toMatch(/^[0-9a-f]{64}$/);
    expect(compileCacheKey("void setup() {}", [{ name: "a.h", content: "x" }], { fqbn: "arduino:avr:uno" })).toBe(key);
  });

  it("changes with everything that changes the build: code, headers, board, libraries, entry file", () => {
    const base = compileCacheKey("code", [], { fqbn: "arduino:avr:uno", libraries: [library("Servo")], entryFile: "main.ino" });
    const variants = [
      compileCacheKey("code ", [], { fqbn: "arduino:avr:uno", libraries: [library("Servo")], entryFile: "main.ino" }),
      compileCacheKey("code", [{ name: "a.h", content: "" }], { fqbn: "arduino:avr:uno", libraries: [library("Servo")], entryFile: "main.ino" }),
      compileCacheKey("code", [], { fqbn: "arduino:avr:nano", libraries: [library("Servo")], entryFile: "main.ino" }),
      compileCacheKey("code", [], { fqbn: "arduino:avr:uno", libraries: [library("Servo", "1.0.1")], entryFile: "main.ino" }),
      compileCacheKey("code", [], { fqbn: "arduino:avr:uno", libraries: [library("Servo", "1.0.0", "other")], entryFile: "main.ino" }),
      compileCacheKey("code", [], { fqbn: "arduino:avr:uno", libraries: [library("Servo")], entryFile: "other.ino" }),
    ];

    expect(new Set([base, ...variants]).size).toBe(variants.length + 1);
  });

  it("ignores the order of the libraries and treats missing options as the defaults", () => {
    const servo = library("Servo");
    const wire = library("Wire");

    expect(compileCacheKey("code", [], { libraries: [servo, wire] })).toBe(compileCacheKey("code", [], { libraries: [wire, servo] }));
    expect(compileCacheKey("code")).toBe(compileCacheKey("code", [], { fqbn: "", libraries: [], entryFile: "sketch.ino" }));
  });
});

describe("CompilationCache", () => {
  it("evicts the least recently written entry beyond its size", () => {
    const cache = new CompilationCache(2);
    cache.set("a", entry("a")).set("b", entry("b")).set("c", entry("c"));

    expect([...cache.keys()]).toEqual(["b", "c"]);
  });

  it("counts a read as a use, so a read entry outlives an older unread one", () => {
    const cache = new CompilationCache(2);
    cache.set("a", entry("a")).set("b", entry("b"));

    expect(cache.get("a")?.result.output).toBe("a");
    cache.set("c", entry("c"));

    expect([...cache.keys()]).toEqual(["a", "c"]);
    expect(cache.get("missing")).toBeUndefined();
  });

  it("replaces an entry written again without growing and keeps 100 entries by default", () => {
    const cache = new CompilationCache();
    for (let index = 0; index < 101; index++) cache.set(`k${index}`, entry(String(index)));
    cache.set("k100", entry("new"));

    expect(cache.size).toBe(100);
    expect(cache.has("k0")).toBe(false);
    expect(cache.get("k100")?.result.output).toBe("new");
  });
});
