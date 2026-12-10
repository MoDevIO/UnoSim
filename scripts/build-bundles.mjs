// Builds the Node bundles of the server, the compile worker and the Tutor UML runtime check.
// Usage: node scripts/build-bundles.mjs <server|worker|tutor-uml-runtime>
// One place for the esbuild options and the aliases: a workspace package that the server imports
// without an alias here starts in no production container (PR #282).
import { mkdir } from "node:fs/promises";
import { build } from "esbuild";

const REQUIRE_BANNER = "import { createRequire } from 'module'; const require = createRequire(import.meta.url);";
const SHARED_ALIAS = { "@shared": "./shared" };
const EMULATOR_ALIASES = {
  "@unosim/avr-emulator/boards": "./packages/avr-emulator/src/boards/index.ts",
  "@unosim/avr-emulator/image": "./packages/avr-emulator/src/image/index.ts",
};

const targets = {
  server: {
    entryPoints: ["server/index.ts"],
    outfile: "dist/index.js",
    banner: { js: REQUIRE_BANNER },
    alias: { ...SHARED_ALIAS, ...EMULATOR_ALIASES },
  },
  worker: {
    entryPoints: ["server/services/workers/compile-worker.ts"],
    outfile: "dist/workers/compile-worker.js",
    banner: { js: REQUIRE_BANNER },
    alias: { ...SHARED_ALIAS, ...EMULATOR_ALIASES },
  },
  "tutor-uml-runtime": {
    entryPoints: ["scripts/check-tutor-uml-runtime.ts"],
    outfile: "dist/tutor-uml-runtime-check.js",
    alias: SHARED_ALIAS,
  },
};

const name = process.argv[2];
const target = targets[name];
if (!target) {
  console.error(`Usage: node scripts/build-bundles.mjs <${Object.keys(targets).join("|")}>`);
  process.exit(1);
}

await mkdir("dist/workers", { recursive: true });
await build({
  platform: "node",
  bundle: true,
  format: "esm",
  packages: "external",
  ...target,
});
