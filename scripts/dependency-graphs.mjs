// Draws the dependency graphs of the codebase into graphs/ (ignored by Git):
//   modules.svg       every module that client/src reaches, in madge's look (dark, cycles in red)
//   architecture.svg  the four roots of the reachability gate, grouped by folder
//   folders.svg       the folder level of the same roots
// Usage: npm run graphs. Needs Graphviz: `dot` in a usual system folder, or its path in GRAPHVIZ_DOT.
// dependency-cruiser is a dev dependency.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const REPO = process.cwd();
const OUT = join(REPO, "graphs");
const ROOTS = ["client/src", "server", "shared", "packages/avr-emulator/src"];
// The package exports neither its binary nor its package.json; the bin entry names the file.
const DEPCRUISE = join(REPO, "node_modules/dependency-cruiser/bin/dependency-cruiser.mjs");

/** madge's colours, so the module graph reads like the graphs made with it before. */
const MODULE_THEME = {
  replace: true,
  graph: { bgcolor: "#111111", splines: "true", rankdir: "LR", fontname: "Arial", fontsize: "14", fontcolor: "#9e9e9e", color: "#3a3a3a" },
  node: { shape: "box", style: "rounded", color: "#c6c5fe", fontcolor: "#c6c5fe", fontname: "Arial", fontsize: "14" },
  edge: { color: "#757575", arrowhead: "normal" },
  modules: [{ criteria: { coreModule: true }, attributes: { color: "#cfffac", fontcolor: "#cfffac" } }],
  dependencies: [{ criteria: { circular: true }, attributes: { color: "#ff6c60" } }],
};

function fail(message) {
  console.error(message);
  process.exit(1);
}

/** `dot` by absolute path: GRAPHVIZ_DOT, else the first of the usual system folders that has it. */
const DOT_FOLDERS = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin"];
const DOT = process.env.GRAPHVIZ_DOT || DOT_FOLDERS.map((folder) => join(folder, "dot")).find((path) => existsSync(path));
if (!DOT || !existsSync(DOT)) {
  fail(`Graphviz is missing: install it (e.g. \`brew install graphviz\` or \`apt install graphviz\`) so that \`dot\` is in ${DOT_FOLDERS.join(", ")}, or set GRAPHVIZ_DOT to its path.`);
}

/** dependency-cruiser's output of one reporter, as DOT text. */
function cruise(args) {
  const result = spawnSync(process.execPath, [DEPCRUISE, ...args], { cwd: REPO, encoding: "utf8", maxBuffer: 1 << 28 });
  if (result.status !== 0) fail(`dependency-cruiser failed: ${result.stderr || result.stdout}`);
  return result.stdout;
}

function render(dot, file) {
  const result = spawnSync(DOT, ["-Tsvg", "-o", join(OUT, file)], { input: dot, encoding: "utf8", maxBuffer: 1 << 28 });
  if (result.status !== 0) fail(`dot failed for ${file}: ${result.stderr}`);
  console.log(`graphs/${file}`);
}

mkdirSync(OUT, { recursive: true });
const configDir = mkdtempSync(join(tmpdir(), "unosim-graphs-"));
try {
  const themed = join(configDir, "module-graph.cjs");
  writeFileSync(themed, `const base = require(${JSON.stringify(resolve(REPO, ".dependency-cruiser.cjs"))});
module.exports = { ...base, options: { ...base.options, reporterOptions: { dot: { theme: ${JSON.stringify(MODULE_THEME)} } } } };
`);
  render(cruise(["client/src", "--config", themed, "--output-type", "dot", "--exclude", "node_modules"]), "modules.svg");
  render(cruise([...ROOTS, "--config", ".dependency-cruiser.cjs", "--output-type", "archi"]), "architecture.svg");
  render(cruise([...ROOTS, "--config", ".dependency-cruiser.cjs", "--output-type", "ddot"]), "folders.svg");
} finally {
  rmSync(configDir, { recursive: true, force: true });
}
