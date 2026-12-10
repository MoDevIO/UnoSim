import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The server and worker bundles use `--packages=external`, so a workspace
 * package would stay an `import` at run time. The production image carries no
 * workspace links and the package exports TypeScript sources; its board entry
 * (`shared/boards.ts` imports it) must therefore be aliased into the bundle.
 */
const scripts = (JSON.parse(readFileSync(join(__dirname, "../../package.json"), "utf8")) as { scripts: Record<string, string> }).scripts;
// Since QA-39 the esbuild options live in one script; the npm scripts only name the target.
const bundleScript = readFileSync(join(__dirname, "../../scripts/build-bundles.mjs"), "utf8");
const targetBlock = (target: string) => {
  const start = bundleScript.indexOf(target === "server" ? "  server: {" : "  worker: {");
  return bundleScript.slice(start, bundleScript.indexOf("\n  },", start));
};

describe("workspace packages in the server bundles", () => {
  it.each([
    ["build:server", "server", "boards"],
    ["build:server", "server", "image"],
    ["build:worker", "worker", "boards"],
    ["build:worker", "worker", "image"],
  ])("%s bundles @unosim/avr-emulator/%s", (name, target, entry) => {
    expect(scripts[name]).toBe(`node scripts/build-bundles.mjs ${target}`);
    expect(targetBlock(target)).toContain("...EMULATOR_ALIASES");
    expect(bundleScript).toContain(`"@unosim/avr-emulator/${entry}": "./packages/avr-emulator/src/${entry}/index.ts"`);
  });
});
