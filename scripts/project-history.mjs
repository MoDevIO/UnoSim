// Measures the project history for docs/PROJEKTBERICHT.md and draws its chart.
//
//   node scripts/project-history.mjs --end 738d6f0f2 --svg docs/PROJEKTBERICHT_ENTWICKLUNG.svg --table
//
// Every value comes from the Git snapshot of a measuring day, never from the working tree. A snapshot is
// the newest commit (committer date) at or before 23:59:59 UTC of that day among the ancestors of --end.
// Metrics:
// - loc: ncloc-style lines in Sonar's source roots (comments and blank lines excluded),
// - tests: static it(/test( definitions in *.test.* and *.spec.* files (an .each counts once),
// - commits: ancestors of --end up to the day,
// - complex / functions: TypeScript functions with ESLint cyclomatic complexity above 15, and all functions.
// Options: --end <rev> (default HEAD), --svg <path>, --json <path>, --table (Markdown table on stdout).
import { spawnSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { ESLint } from "eslint";
import tsParser from "@typescript-eslint/parser";
import ts from "typescript";
import { renderHistoryChart } from "./project-history-chart.mjs";

const REPO = process.cwd();
const COMPLEXITY_LIMIT = 15;

/** Measuring days: dense around growth spurts, refactorings and the summer pause. */
const DAYS = [
  "2025-12-03", "2025-12-10", "2025-12-18", "2025-12-31", "2026-01-05", "2026-01-15", "2026-01-22",
  "2026-01-29", "2026-02-06", "2026-02-13", "2026-02-15", "2026-02-22", "2026-02-28", "2026-03-07",
  "2026-03-22", "2026-03-23", "2026-03-24", "2026-03-25", "2026-03-31", "2026-04-15", "2026-04-30",
  "2026-05-12", "2026-05-26", "2026-06-30", "2026-08-01", "2026-09-01", "2026-09-02", "2026-09-06",
  "2026-09-13", "2026-09-20", "2026-09-30", "2026-10-09", "2026-10-18", "2026-10-19", "2026-10-23",
  "2026-10-31", "2026-11-07", "2026-11-14", "2026-11-21", "2026-11-30", "2026-12-01", "2026-12-02",
  "2026-12-05", "2026-12-07", "2026-12-10", "2026-12-11", "2026-12-12",
];

const SONAR_SOURCE_FILE = /^(client\/src|server|shared|tools|scripts|packages\/avr-emulator\/src)\/.*\.(ts|tsx|js|jsx|mjs|cjs|css)$/;
const TYPESCRIPT_FILE = /\.tsx?$/;
const TEST_PATH = /(^|\/)(tests|e2e|__tests__)\/|\.(test|spec)\./;
const SONAR_EXCLUDED_PATH = /^(server\/arduino-cache\/|.*\/(?:node_modules|dist)\/|(?:.*\/)?\.DS_Store$)/;
const TEST_FILE = /\.(test|spec)\.[cm]?[jt]sx?$/;
const TEST_DEFINITION = /^(?:it|test)(?:\.(?:only|skip|todo|concurrent|fails|each))*(?:<[^>]*>)?\s*\(/;

function git(args, options = {}) {
  const result = spawnSync("git", ["-C", REPO, ...args], { maxBuffer: 1 << 30, ...options }); // NOSONAR S4036 - the maintainer's git, as in the other repository scripts
  if (result.status !== 0) throw new Error(`git ${args[0]} failed: ${result.stderr}`);
  return result.stdout;
}

/** Ancestors of `end`, newest first, with their committer dates. */
function readCommits(end) {
  return git(["log", "--format=%H %cI", end])
    .toString()
    .trim()
    .split("\n")
    .map((line) => {
      const [sha, date] = line.split(" ");
      return { sha, time: Date.parse(date) };
    });
}

/** Contents of the given blobs, read in one `git cat-file --batch` call. */
function readBlobs(shas) {
  const out = git(["cat-file", "--batch"], { input: shas.join("\n") + "\n" });
  const blobs = new Map();
  let offset = 0;
  for (const sha of shas) {
    const headerEnd = out.indexOf(10, offset);
    const size = Number(out.subarray(offset, headerEnd).toString().split(" ")[2]);
    blobs.set(sha, out.subarray(headerEnd + 1, headerEnd + 1 + size).toString("utf8"));
    offset = headerEnd + 1 + size + 1;
  }
  return blobs;
}

function listFiles(commit) {
  return git(["ls-tree", "-r", "-z", commit])
    .toString()
    .split("\0")
    .filter(Boolean)
    .map((entry) => {
      const [meta, path] = entry.split("\t");
      return { sha: meta.split(" ")[2], path };
    });
}

function countCodeLines(text, filePath) {
  const lineStarts = [0];
  for (let index = text.indexOf("\n"); index !== -1; index = text.indexOf("\n", index + 1)) {
    lineStarts.push(index + 1);
  }
  const codeLines = new Uint8Array(lineStarts.length);
  let currentLine = 0;
  const markSpan = (start, end) => {
    if (end <= start) return;
    while (lineStarts[currentLine + 1] <= start) currentLine++;
    let lastLine = currentLine;
    while (lineStarts[lastLine + 1] < end) lastLine++;
    codeLines.fill(1, currentLine, lastLine + 1);
    currentLine = lastLine;
  };
  const extension = filePath.slice(filePath.lastIndexOf("."));

  if (/\.(ts|tsx|js|jsx|mjs|cjs)$/.test(filePath)) {
    const languageVariant = /\.(tsx|jsx)$/.test(filePath) ? ts.LanguageVariant.JSX : ts.LanguageVariant.Standard;
    const scanner = ts.createScanner(ts.ScriptTarget.Latest, true, languageVariant, text);
    while (scanner.scan() !== ts.SyntaxKind.EndOfFileToken) {
      markSpan(scanner.getTokenPos(), scanner.getTextPos());
    }
  } else if (extension === ".css") {
    let inComment = false;
    let quote = "";
    let escaped = false;
    for (let index = 0; index < text.length; index++) {
      const character = text[index];
      if (character === "\n") {
        currentLine++;
        escaped = false;
        continue;
      }
      if (inComment) {
        if (character === "*" && text[index + 1] === "/") {
          inComment = false;
          index++;
        }
        continue;
      }
      if (quote) {
        codeLines[currentLine] = 1;
        if (escaped) escaped = false;
        else if (character === "\\") escaped = true;
        else if (character === quote) quote = "";
        continue;
      }
      if (character === "/" && text[index + 1] === "*") {
        inComment = true;
        index++;
      } else if (character === "'" || character === '"') {
        codeLines[currentLine] = 1;
        quote = character;
      } else if (!/\s/.test(character)) {
        codeLines[currentLine] = 1;
      }
    }
  }
  return codeLines.reduce((total, isCode) => total + isCode, 0);
}
const countTests = (text) => text.split("\n").filter((line) => TEST_DEFINITION.test(line.trimStart())).length;

const eslint = new ESLint({
  cwd: REPO,
  overrideConfigFile: true,
  overrideConfig: [{
    files: ["**/*.ts", "**/*.tsx"],
    languageOptions: { parser: tsParser, parserOptions: { ecmaFeatures: { jsx: true } } },
    rules: { complexity: ["warn", 0] },
  }],
});

/** Cyclomatic complexity of every function in a file; cached per blob. */
const complexityCache = new Map();
async function complexities(sha, path, text) {
  if (!complexityCache.has(sha)) {
    const [result] = await eslint.lintText(text, { filePath: join(REPO, path) });
    if (result.messages.some((message) => message.fatal)) throw new Error(`cannot parse ${path} (${sha})`);
    const values = result.messages
      .filter((message) => message.ruleId === "complexity")
      .map((message) => Number(/complexity of (\d+)/.exec(message.message)[1]));
    complexityCache.set(sha, values);
  }
  return complexityCache.get(sha);
}

const blobCache = new Map();
function contentsOf(files) {
  const missing = [...new Set(files.map((file) => file.sha))].filter((sha) => !blobCache.has(sha));
  for (const [sha, text] of readBlobs(missing)) blobCache.set(sha, text);
}

async function measureSnapshot(commit) {
  const files = listFiles(commit);
  const production = files.filter((file) =>
    SONAR_SOURCE_FILE.test(file.path) && !TEST_PATH.test(file.path) && !SONAR_EXCLUDED_PATH.test(file.path)
  );
  const typescript = production.filter((file) => TYPESCRIPT_FILE.test(file.path));
  const tests = files.filter((file) => TEST_FILE.test(file.path));
  contentsOf([...production, ...tests]);
  const metrics = { loc: 0, tests: 0, functions: 0, complex: 0 };
  for (const file of production) {
    const text = blobCache.get(file.sha);
    metrics.loc += countCodeLines(text, file.path);
  }
  for (const file of typescript) {
    if (file.path.endsWith(".d.ts")) continue;
    const text = blobCache.get(file.sha);
    const values = await complexities(file.sha, file.path, text);
    metrics.functions += values.length;
    metrics.complex += values.filter((value) => value > COMPLEXITY_LIMIT).length;
  }
  for (const file of tests) metrics.tests += countTests(blobCache.get(file.sha));
  return metrics;
}

/** Longest stretches without a commit: gaps of at least `minDays` between consecutive commits. */
function commitPauses(commits, minDays) {
  const times = commits.map((commit) => commit.time).sort((a, b) => a - b);
  const pauses = [];
  for (let i = 1; i < times.length; i++) {
    const days = (times[i] - times[i - 1]) / 86_400_000;
    if (days >= minDays) pauses.push({ last: new Date(times[i - 1]), next: new Date(times[i]) });
  }
  return pauses;
}

function markdownTable(rows) {
  const de = (value, digits = 0) =>
    value.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
  const lines = [
    "| Stichtag | Sonar-Bereich (Codezeilen-Proxy) | Testdefinitionen | Commits kumuliert | Funktionen > 15 | Funktionen gesamt | je 1.000 Funktionen |",
    "|---|---:|---:|---:|---:|---:|---:|",
  ];
  for (const row of rows) {
    const [year, month, day] = row.day.split("-");
    lines.push(`| ${day}.${month}.${year} | ${de(row.loc)} | ${de(row.tests)} | ${de(row.commits)} | ${row.complex} | ${de(row.functions)} | ${de(row.complexPerThousand, 1)} |`);
  }
  return lines.join("\n");
}

const { values: options } = parseArgs({
  options: {
    end: { type: "string", default: "HEAD" },
    svg: { type: "string" },
    json: { type: "string" },
    table: { type: "boolean", default: false },
  },
});
const commits = readCommits(options.end);
const endCommit = git(["rev-parse", "--short=9", options.end]).toString().trim();
const rows = [];
for (const day of DAYS) {
  const cutoff = Date.parse(`${day}T23:59:59Z`);
  const included = commits.filter((commit) => commit.time <= cutoff);
  const snapshot = included.reduce((newest, commit) => (commit.time > newest.time ? commit : newest), included[0]);
  const metrics = await measureSnapshot(snapshot.sha);
  rows.push({
    day,
    commit: snapshot.sha.slice(0, 9),
    commits: included.length,
    ...metrics,
    complexPerThousand: (1000 * metrics.complex) / metrics.functions,
  });
  process.stderr.write(`${day} ${snapshot.sha.slice(0, 9)}\n`);
}

const history = {
  end: endCommit,
  first: new Date(Math.min(...commits.map((commit) => commit.time))),
  last: new Date(Math.max(...commits.map((commit) => commit.time))),
  pauses: commitPauses(commits, 30),
  rows,
};
if (options.json) writeFileSync(options.json, JSON.stringify(history, null, 1) + "\n");
if (options.svg) writeFileSync(options.svg, renderHistoryChart(history));
if (options.table) console.log(markdownTable(rows));
