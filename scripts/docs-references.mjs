import { basename, dirname, join } from "node:path";

/**
 * Reference checks for the Markdown documentation (used by check-docs.mjs).
 *
 * Besides `[text](path)` links, a document names files in code spans
 * (`server/foo.ts`) and links to headings and lines. None of these may point
 * at something that no longer exists.
 */

/** Documents that describe a past state; their references are not kept current. */
const HISTORICAL_PREFIXES = [
  "docs/archive/",
  "docs/proposals/results/",
  "docs/proposals/spike-", // measurements of a past spike
];
const HISTORICAL_FILES = new Set([
  "CHANGELOG.md",
  "docs/QUALITY_AUDIT.md", // dated report; its measures name files it removed
  "docs/proposals/browser-emulation-plan.md", // plan, deleted when the work is done
  "docs/proposals/browser-emulation-status.md",
  "docs/proposals/report-tutor-classic-uml.md",
  "docs/proposals/report-tutor-debug-graphics.md",
  "docs/proposals/report-tutor-question-graphics-mode.md",
  "docs/proposals/report-tutor-test-completion.md",
  "docs/proposals/report-tutor-test-coverage-2026-11-11.md",
  "docs/proposals/review-tutor-classic-uml-2026-11-13.md",
  "docs/proposals/review-tutor-review-capture-2026-11-11.md",
  "docs/proposals/review-tutor-test-completion-2026-11-12.md",
]);

/**
 * Names a document may use without the file being in the repository, each with
 * the reason. Entries match a whole path, or a directory prefix when they end in `/`.
 * A third element limits the entry to one document.
 */
const KNOWN_ABSENT = [
  ["dist/", "build output"],
  ["capacity-test-results/", "measurement output, ignored by Git"],
  ["capacity-calibration.json", "output of npm run capacity:calibrate"],
  ["capacity-calibration.md", "output of npm run capacity:calibrate"],
  ["report.json", "output of the Tutor quality run"],
  ["report.md", "output of the Tutor quality run"],
  ["font_selectors.json", "output of the font measurement"],
  ["font_size_report_DATUM.md", "output of the font measurement, ignored by Git"],
  ["README_FONT_MEASUREMENT.md", "measurement notes kept outside the repository"],
  ["channels/stable.json", "file in the external examples repository"],
  ["library.properties", "file of an Arduino library, not of this repository"],
  ["schulgeraet-chrome.json", "example name for a measurement a person saves"],
  ["THEMA_INHALT.md", "naming pattern"],
  ["NNNN-titel.md", "naming pattern"],
  ["AGENTS.md", "local agent instructions, ignored by Git"],
  ["CLAUDE.md", "local agent instructions, ignored by Git"],
  [".superpowers/", "local agent workspace, ignored by Git"],
  ["tutor/quality-cases.yaml", "authoring manifest of a course content repository, not of this one"],
  ["tutor/models.yaml", "model catalog file in the external examples repository (ADR 0012)"],
  ["storage/tutor/", "runtime data the server writes, ignored by Git"],
  ["arduino_mega.svg", "user-supplied source drawing, kept only as ArduinoMega.source.svg", "assets/boards/README.md"],
  ["arduino_nano.svg", "user-supplied source drawing, kept only as ArduinoNano.source.svg", "assets/boards/README.md"],
  // The implementation plan and post-mortem appendices of the SerialOutput SSOT
  // (sections 10-12, appendices C-F) name files of the migration that were
  // deleted or renamed later. The normative sections 1-9 are still checked.
  ...[
    "src/utils/arduino-output-parser.ts",
    "tests/unit/arduino-output-parser.test.ts",
    "tests/client/serial-monitor.ui.test.ts",
    "e2e/serial-output-batching.spec.ts",
    "e2e/serial-output-stress.spec.ts",
    "e2e/phase7r-keyboard-dropping.spec.ts",
    "client/src/hooks/use-simulation-controls.ts",
    "TODO.md",
    "ssot_serial_parser_architecture.md",
    "ssot/ssot_serial_parser_architecture.md",
  ].map((name) => [name, "file of the SerialOutput migration plan, deleted or never created", "ssot/ssot_function_definition_SerialOutput.md"]),
];

const FILE_EXTENSION = /\.(md|ts|tsx|mjs|cjs|js|json|yml|yaml|sh|svg|css|html|properties)$/;
const NOT_A_PATH = /[*<>{}$|()\\]/;

function isHistorical(file) {
  return HISTORICAL_FILES.has(file) || HISTORICAL_PREFIXES.some((prefix) => file.startsWith(prefix));
}

function isKnownAbsent(path, documentFile) {
  return KNOWN_ABSENT.some(([entry, , scope]) => {
    if (scope && scope !== documentFile) return false;
    return entry.endsWith("/") ? path.startsWith(entry) : path === entry;
  });
}

/** Fenced code blocks hold examples, not references to this repository. */
function withoutFences(text) {
  return text.replaceAll(/^(```|~~~)[^\n]*\n[\s\S]*?^\1[ \t]*$/gm, (block) => block.replaceAll(/[^\n]/g, ""));
}

/** GitHub's heading anchor: lower case, punctuation dropped, spaces to hyphens. */
export function headingSlug(heading) {
  return heading
    .trim()
    .toLowerCase()
    .replaceAll("`", "")
    .replaceAll(/[^\p{L}\p{N}\s_-]/gu, "")
    .replaceAll(/\s/g, "-");
}

function headingSlugs(text) {
  const slugs = new Set();
  for (const line of text.split("\n")) {
    const heading = /^#{1,6}[ \t]+(\S.*)$/.exec(line);
    if (heading) slugs.add(headingSlug(heading[1]));
  }
  return slugs;
}

/** `file.ts:12` and `file.md#heading` name the file `file.ts` / `file.md`. */
function stripLocation(token) {
  const cut = token.search(/[#:]/);
  return cut === -1 ? token : token.slice(0, cut);
}

/** A path named in a code span: does something in the repository carry it? */
function resolvesInRepository(token, documentFile, tracked, basenames) {
  const candidates = [token, join(dirname(documentFile), token), join("docs", token), join("ssot", token)];
  const exact = candidates.some((candidate) => tracked.has(candidate) || [...tracked].some((file) => file.startsWith(`${candidate}/`)));
  if (exact) return true;
  if (token.includes("/")) return [...tracked].some((file) => file.endsWith(`/${token}`));
  return basenames.has(token);
}

function codeSpanProblems(file, text, tracked, basenames) {
  const problems = [];
  withoutFences(text).split("\n").forEach((line, index) => {
    for (const match of line.matchAll(/`([^`\s]+)`/g)) {
      const token = stripLocation(match[1]).replace(/^\.\//, "");
      const looksLikeFile = FILE_EXTENSION.test(token) && !NOT_A_PATH.test(token) && !token.startsWith("http") && !token.startsWith("/");
      const bareExtension = token.startsWith(".") && !token.includes("/");
      if (!looksLikeFile || bareExtension || isKnownAbsent(token, file)) continue;
      if (!resolvesInRepository(token, file, tracked, basenames)) problems.push(`${file}:${index + 1} -> \`${token}\` (file not found)`);
    }
  });
  return problems;
}

function linkFragmentProblems(file, text, tracked, readText) {
  const problems = [];
  for (const match of text.matchAll(/\]\(([^()\s#]*)#([^()\s]+)\)/g)) {
    const [, path, fragment] = match;
    if (/^[a-z]+:/i.test(path)) continue;
    const target = path ? join(dirname(file), path) : file;
    if (!tracked.has(target)) continue; // a missing target is reported by the link check
    const lines = fragment.match(/^L(\d+)(?:-L(\d+))?$/);
    if (lines) {
      const last = Number(lines[2] ?? lines[1]);
      const length = readText(target).split("\n").length;
      if (last > length) problems.push(`${file} -> ${path}#${fragment} (file has ${length} lines)`);
    } else if (target.endsWith(".md") && !headingSlugs(readText(target)).has(fragment)) {
      problems.push(`${file} -> ${path}#${fragment} (heading not found)`);
    }
  }
  return problems;
}

/**
 * @param {string[]} trackedFiles repository-relative paths Git tracks
 * @param {(path: string) => string} readText
 * @returns {string[]} one line per broken reference
 */
export function findReferenceProblems(trackedFiles, readText) {
  const tracked = new Set(trackedFiles);
  const basenames = new Set(trackedFiles.map((file) => basename(file)));
  const problems = [];
  for (const file of trackedFiles) {
    if (!file.endsWith(".md") || isHistorical(file)) continue;
    const text = readText(file);
    problems.push(...codeSpanProblems(file, text, tracked, basenames), ...linkFragmentProblems(file, text, tracked, readText));
  }
  return problems;
}
