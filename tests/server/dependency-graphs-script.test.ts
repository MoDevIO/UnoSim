import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const script = join(process.cwd(), "scripts/dependency-graphs.mjs");

describe("dependency graph script", () => {
  it("stops with a clear message when Graphviz is missing", () => {
    // A PATH without `dot`; dependency-cruiser does not need the PATH.
    const emptyBin = mkdtempSync(join(tmpdir(), "unosim-no-dot-"));
    try {
      const result = spawnSync(process.execPath, [script], {
        cwd: process.cwd(),
        encoding: "utf8",
        env: { ...process.env, PATH: emptyBin },
      });

      expect(result.status).toBe(1);
      expect(result.stderr).toContain("Graphviz is missing");
    } finally {
      rmSync(emptyBin, { recursive: true, force: true });
    }
  });
});
