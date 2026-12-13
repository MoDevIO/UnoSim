import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Tells the local Playwright run whether `dist/` is as new as everything it is built from, so the run can
 * skip a rebuild of about half a minute. Exit code 0: skip the build; 1: build.
 *
 * - `CI` set: never skip, a CI run always tests a fresh build.
 * - `E2E_SKIP_BUILD=1`: skip when `dist/` exists, whatever the sources say.
 * - Otherwise `dist/` is current when its oldest main output is not older than the newest source file.
 */
const SOURCE_DIRECTORIES = ["client", "server", "shared", "packages/avr-emulator/src", "public"];
const SOURCE_FILES = [
  "package.json",
  "package-lock.json",
  "vite.config.ts",
  "tsconfig.json",
  "postcss.config.js",
  "tailwind.config.ts",
  "scripts/build-bundles.mjs",
  "scripts/check-bundle-budget.mjs",
];
const OUTPUT_FILES = ["dist/index.js", "dist/public/index.html"];

async function modifiedTime(path) {
  try {
    return (await stat(path)).mtimeMs;
  } catch {
    return undefined;
  }
}

async function newestIn(directory) {
  let newest = 0;
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return newest;
  }
  for (const entry of entries) {
    if (entry.name === "node_modules" || entry.name.startsWith(".")) continue;
    const path = join(directory, entry.name);
    const time = entry.isDirectory() ? await newestIn(path) : await modifiedTime(path);
    if (time !== undefined && time > newest) newest = time;
  }
  return newest;
}

/** @returns {Promise<{ current: boolean, reason: string }>} */
export async function buildIsCurrent({ root = process.cwd(), env = process.env } = {}) {
  if (env.CI) return { current: false, reason: "CI always builds" };
  const outputTimes = await Promise.all(OUTPUT_FILES.map((file) => modifiedTime(join(root, file))));
  if (outputTimes.some((time) => time === undefined)) return { current: false, reason: "dist/ is missing or incomplete" };
  if (env.E2E_SKIP_BUILD === "1") return { current: true, reason: "E2E_SKIP_BUILD=1" };
  const oldestOutput = Math.min(...outputTimes);
  const sourceTimes = await Promise.all([
    ...SOURCE_DIRECTORIES.map((directory) => newestIn(join(root, directory))),
    ...SOURCE_FILES.map(async (file) => (await modifiedTime(join(root, file))) ?? 0),
  ]);
  const newestSource = Math.max(...sourceTimes);
  return newestSource <= oldestOutput
    ? { current: true, reason: "dist/ is newer than every source" }
    : { current: false, reason: "a source is newer than dist/" };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { current, reason } = await buildIsCurrent();
  console.log(current ? `[e2e] skipping the build: ${reason}` : `[e2e] building: ${reason}`);
  process.exit(current ? 0 : 1);
}
