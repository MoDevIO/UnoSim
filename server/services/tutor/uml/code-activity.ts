import { TUTOR_UML_PROFILE } from "@shared/tutor-uml-profile";
import { CODE_ACTIVITY_MAX_TARGETS } from "@shared/code-activity";
import type { SyntaxNode } from "@lezer/common";
import type { CodeActivityProblem, CodeActivityTarget, CodeActivityTargetInfo } from "@shared/code-activity";
import type { TutorLanguage } from "@shared/tutor-language";
import type { UmlActivityStep, UmlCodeContext, UmlSourceRef, ValidUmlProposal } from "@shared/tutor-uml";
import { buildActivityBody } from "./excerpt";
import { reachesEnd, type UmlExportOptions } from "./export";
import {
  ARDUINO_RUNTIME_OVERRIDE,
  children,
  functionName,
  hasArduinoRuntimeFacts,
  nodesNamed,
  readUmlSourcesDetailed,
  sourceLine,
  type UmlSourceDocument,
} from "./source";
import { callbackValueReference, diagramCounts } from "./validate";

/**
 * The activity diagram of the code in the editor: a whole sketch (setup and loop) or one function, built by
 * the application from the code with the Tutor's own builder. No provider takes part; the proposal is
 * app-owned like the Tutor's excerpts, so it needs no model-proposal validation, only the runtime facts
 * the Arduino view relies on (decision E4).
 */
export interface CodeActivityInput {
  readonly code: string;
  readonly entryFile?: string;
  readonly headers?: readonly { readonly name: string; readonly content: string }[];
  readonly board?: string;
  readonly language?: TutorLanguage;
}
export type CodeActivityBuild =
  | {
      readonly ok: true;
      readonly proposal: ValidUmlProposal;
      readonly exportOptions: UmlExportOptions;
      readonly targets: CodeActivityTargetInfo[];
    }
  | { readonly ok: false; readonly problem: CodeActivityProblem; readonly targets: CodeActivityTargetInfo[] };

/** Bounds the renderer queue and what a learner can still read; the renderer's own limits stay as they are. */
export const CODE_ACTIVITY_LIMITS = { nodes: 40, edges: 80 } as const;

const TITLES = {
  de: { sketch: "Ablauf: setup() und loop()", function: (name: string) => `Ablauf: ${name}()` },
  en: { sketch: "Flow: setup() and loop()", function: (name: string) => `Flow: ${name}()` },
} as const;
const SKETCH_TARGET: CodeActivityTargetInfo = { target: { kind: "sketch" }, label: "setup() / loop()" };
const MAX_LABEL_CHARS = 200;
const MAX_FILE_CHARS = 180;
const MAX_NAME_CHARS = 100;
const truncated = (label: string): string => (label.length <= MAX_LABEL_CHARS ? label : `${label.slice(0, MAX_LABEL_CHARS - 1)}\u2026`);
const SKETCH_PURPOSE = "Ablauf des Sketches: setup() einmal, danach loop() immer wieder";

interface FunctionInfo {
  readonly doc: UmlSourceDocument;
  readonly node: SyntaxNode;
  readonly block: SyntaxNode;
  readonly name: string;
  readonly line: number;
}
interface Project {
  readonly context: UmlCodeContext;
  readonly docs: readonly UmlSourceDocument[];
  readonly entryFile: string;
  readonly language: TutorLanguage;
  readonly functions: readonly FunctionInfo[];
}
type Made = { readonly proposal: ValidUmlProposal; readonly options: UmlExportOptions } | { readonly problem: CodeActivityProblem };

const KEYWORDS: Readonly<Record<string, string>> = {
  SwitchStatement: "switch",
  DoStatement: "do-while",
  BreakStatement: "break",
  ContinueStatement: "continue",
  GotoStatement: "goto",
  ReturnStatement: "return",
  ForStatement: "for",
  WhileStatement: "while",
  IfStatement: "if",
  TryStatement: "try",
  LabeledStatement: "label",
  CompoundStatement: "block",
  ThrowStatement: "throw",
};
/** A learner's word for the statement; any other node is "this statement", never the parser's node name. */
const statementKeyword = (node: SyntaxNode): string => KEYWORDS[node.name] ?? "this statement";

const isReturn = (step: UmlActivityStep): boolean => step.type === "action" && /^return\b/.test(step.code.trim());
const nestedLists = (step: UmlActivityStep): UmlActivityStep[][] => {
  if (step.type === "decision") return [step.whenTrue, step.whenFalse];
  return step.type === "loop" ? [step.body] : [];
};
/** The first step of `steps`, in reading order and at any depth, that `fits`. */
function findStep(steps: readonly UmlActivityStep[], fits: (step: UmlActivityStep) => boolean): UmlActivityStep | undefined {
  for (const step of steps) {
    if (fits(step)) return step;
    for (const list of nestedLists(step)) {
      const found = findStep(list, fits);
      if (found) return found;
    }
  }
  return undefined;
}
/** setup/loop: a return anywhere but as the last top-level step (the drawn path would go on after it). */
function firstNestedReturn(steps: readonly UmlActivityStep[]): UmlActivityStep | undefined {
  return findStep(steps.slice(0, -1), isReturn) ?? findStep(steps.slice(-1).flatMap(nestedLists).flat(), isReturn);
}
/** Functions: a return inside the body of a loop (at any depth below it). */
function firstReturnInLoop(steps: readonly UmlActivityStep[]): UmlActivityStep | undefined {
  const loop = findStep(steps, (step) => step.type === "loop" && findStep(step.body, isReturn) !== undefined);
  return loop?.type === "loop" ? findStep(loop.body, isReturn) : undefined;
}
/** Functions: the first step after a decision every path of which returns; it never runs. */
function firstUnreachable(steps: readonly UmlActivityStep[]): UmlActivityStep | undefined {
  for (const [index, step] of steps.entries()) {
    if (index < steps.length - 1 && !reachesEnd([step])) return steps[index + 1];
    for (const list of nestedLists(step)) {
      const found = firstUnreachable(list);
      if (found) return found;
    }
  }
  return undefined;
}
const isEmptyAction = (step: UmlActivityStep | undefined): boolean => step?.type === "action" && step.code.trim() === ";";
/**
 * The Tutor's builder draws `while (x);` as a loop around a lone `;`, which is no body to show (empty-loop);
 * a `;` anywhere else is an empty statement. The builder itself stays as the Tutor uses it.
 */
function firstEmpty(steps: readonly UmlActivityStep[]): { step: UmlActivityStep; problem: Pick<CodeActivityProblem, "detail" | "statement"> } | undefined {
  for (const step of steps) {
    if (step.type === "loop" && isEmptyAction(step.body[0]) && step.body.length <= 2)
      return { step, problem: { detail: "empty-loop", statement: step.body.length === 2 ? "for" : "while" } };
    if (step.type === "action" && step.code.split("\n").some((line) => line.trim() === ";")) return { step, problem: { detail: "empty-statement" } };
    for (const list of nestedLists(step)) {
      const found = firstEmpty(list);
      if (found) return found;
    }
  }
  return undefined;
}

function refOfFunction(fn: FunctionInfo): UmlSourceRef {
  return { file: fn.doc.file, startLine: fn.line, endLine: sourceLine(fn.doc, Math.max(fn.node.from, fn.node.to - 1)) };
}
const at = (fn: FunctionInfo, node?: SyntaxNode): { file: string; line: number } => ({
  file: fn.doc.file,
  line: node ? sourceLine(fn.doc, node.from) : fn.line,
});
const atStep = (step: UmlActivityStep): { file: string; line: number } => ({ file: step.ref.file, line: step.ref.startLine });

function topLevelFunctions(docs: readonly UmlSourceDocument[]): FunctionInfo[] {
  return docs.flatMap((doc) =>
    nodesNamed(doc, "FunctionDefinition").flatMap((node) => {
      const name = node.parent?.name === "Program" ? functionName(doc, node) : undefined;
      const block = children(node).find(({ name: part }) => part === "CompoundStatement");
      return name && block ? [{ doc, node, block, name, line: sourceLine(doc, node.from) }] : [];
    }),
  );
}

/** The sketch first, then the free functions: the main file's, then the headers' in the order they were sent. */
function listTargets(project: Project): CodeActivityTargetInfo[] {
  const free = project.functions.filter(({ name }) => name !== "setup" && name !== "loop");
  const entry = (fn: FunctionInfo) => fn.doc.file === project.entryFile;
  const ordered = [...free.filter(entry), ...free.filter((fn) => !entry(fn))];
  // Every entry stays within the response schema: a function that cannot be named in it is not offered.
  const infos = ordered.filter(({ doc, name }) => doc.file.length <= MAX_FILE_CHARS && name.length <= MAX_NAME_CHARS).map((fn): CodeActivityTargetInfo => ({
    target: { kind: "function", file: fn.doc.file, line: fn.line, name: fn.name },
    label: truncated(entry(fn) ? `${fn.name}()` : `${fn.name}() – ${fn.doc.file}`),
  }));
  return [SKETCH_TARGET, ...infos].slice(0, CODE_ACTIVITY_MAX_TARGETS);
}

/** The callback `name` as the Arduino core calls it: exactly one `void name()` definition, in the main file. */
function callbackFunction(project: Project, name: "setup" | "loop"): FunctionInfo | undefined {
  const found = project.functions.filter((fn) => fn.name === name);
  if (found.length !== 1 || found[0].doc.file !== project.entryFile) return undefined;
  const signature = textWithoutComments(found[0].doc, found[0].node.from, found[0].block.from).trim();
  return new RegExp(String.raw`^void\s+${name}\s*\(\s*(?:void)?\s*\)$`).test(signature) ? found[0] : undefined;
}

/** The text between two offsets without the comments in it (a comment may stand between `)` and `{`). */
function textWithoutComments(doc: UmlSourceDocument, from: number, to: number): string {
  const comments = doc.nodes.filter(({ name, from: start, to: end }) => name.endsWith("Comment") && start >= from && end <= to).sort((a, b) => a.from - b.from);
  let text = "";
  let at = from;
  for (const comment of comments) {
    text += `${doc.text.slice(at, comment.from)} `;
    at = comment.to;
  }
  return text + doc.text.slice(at, to);
}

function oversized(proposal: ValidUmlProposal): CodeActivityProblem | undefined {
  const { nodes, edges } = diagramCounts(proposal);
  return nodes > CODE_ACTIVITY_LIMITS.nodes || edges > CODE_ACTIVITY_LIMITS.edges ? { reason: "too-large" } : undefined;
}

type Body = { readonly steps: UmlActivityStep[] } | { readonly problem: CodeActivityProblem };
function bodyOf(fn: FunctionInfo): Body {
  const built = buildActivityBody(fn.doc, fn.block);
  if (!built.ok)
    return {
      problem: {
        reason: "unsupported-statement",
        detail: built.detail,
        ...(built.node ? { statement: statementKeyword(built.node) } : {}),
        ...at(fn, built.node),
      },
    };
  const empty = firstEmpty(built.steps);
  if (empty) return { problem: { reason: "unsupported-statement", ...empty.problem, ...atStep(empty.step) } };
  return { steps: built.steps };
}

/** The checks of the Arduino runtime view before any step is built: first violation wins. */
function runtimeProblem(project: Project): CodeActivityProblem | undefined {
  if (!hasArduinoRuntimeFacts(project.context)) return { reason: "unsupported-board" };
  const override = project.functions.find(({ name }) => ARDUINO_RUNTIME_OVERRIDE.test(name));
  if (override) return { reason: "runtime-override", name: override.name, ...at(override) };
  if (!callbackFunction(project, "setup") || !callbackFunction(project, "loop")) return { reason: "missing-callbacks" };
  for (const doc of project.docs) {
    const node = callbackValueReference(doc);
    if (node) return { reason: "callback-reference", file: doc.file, line: sourceLine(doc, node.from) };
  }
  return undefined;
}

function sketchProposal(project: Project): Made {
  const problem = runtimeProblem(project);
  if (problem) return { problem };
  const setup = callbackFunction(project, "setup")!;
  const loop = callbackFunction(project, "loop")!;
  const bodies = [bodyOf(setup), bodyOf(loop)];
  for (const body of bodies) if ("problem" in body) return body;
  const [setupSteps, loopSteps] = bodies.map((body) => ("steps" in body ? body.steps : []));
  const nested = firstNestedReturn(setupSteps) ?? firstNestedReturn(loopSteps);
  if (nested) return { problem: { reason: "nested-return", detail: "in-callback", ...atStep(nested) } };
  const [setupRef, loopRef] = [refOfFunction(setup), refOfFunction(loop)];
  // App-owned: built from the code by the application, never by a provider (like the Tutor's excerpts).
  const proposal = {
    version: 1,
    profile: TUTOR_UML_PROFILE,
    status: "diagram",
    kind: "activity",
    purpose: SKETCH_PURPOSE,
    scope: {
      file: project.entryFile,
      startLine: Math.min(setupRef.startLine, loopRef.startLine),
      endLine: Math.max(setupRef.endLine, loopRef.endLine),
    },
    runtime: "arduino-setup-loop",
    setup: { ref: setupRef, body: setupSteps },
    loop: { ref: loopRef, body: loopSteps },
  } as unknown as ValidUmlProposal;
  const tooLarge = oversized(proposal);
  if (tooLarge) return { problem: tooLarge };
  return { proposal, options: { title: TITLES[project.language].sketch, language: project.language } };
}

function functionProposal(project: Project, target: Extract<CodeActivityTarget, { kind: "function" }>): Made {
  const fn = project.functions.find(
    ({ doc, name, line }) => doc.file === target.file && line === target.line && name === target.name && name !== "setup" && name !== "loop",
  );
  if (!fn) return { problem: { reason: "target-missing" } };
  const body = bodyOf(fn);
  if ("problem" in body) return body;
  const inLoop = firstReturnInLoop(body.steps);
  if (inLoop) return { problem: { reason: "nested-return", detail: "in-loop", ...atStep(inLoop) } };
  const unreachable = firstUnreachable(body.steps);
  if (unreachable) return { problem: { reason: "unsupported-statement", detail: "unreachable", ...atStep(unreachable) } };
  // App-owned, like the sketch's proposal.
  const proposal = {
    version: 1,
    profile: TUTOR_UML_PROFILE,
    status: "diagram",
    kind: "activity",
    purpose: `Ablauf der Funktion ${fn.name}()`,
    scope: refOfFunction(fn),
    body: body.steps,
  } as unknown as ValidUmlProposal;
  const tooLarge = oversized(proposal);
  if (tooLarge) return { problem: tooLarge };
  return { proposal, options: { title: TITLES[project.language].function(fn.name), language: project.language, returnsEndPaths: true } };
}

/** A file or function name beyond the response schema's bounds is left out of the problem (the line stays). */
function withinSchema({ file, name, ...rest }: CodeActivityProblem): CodeActivityProblem {
  return {
    ...rest,
    ...(file !== undefined && file.length <= MAX_FILE_CHARS ? { file } : {}),
    ...(name !== undefined && name.length <= MAX_NAME_CHARS ? { name } : {}),
  };
}

/** The proposal and export options for what the editor asks to see; or the reason the code cannot be drawn. */
export function buildCodeActivity(input: CodeActivityInput, target: CodeActivityTarget): CodeActivityBuild {
  const entryFile = input.entryFile ?? "sketch.ino";
  const context: UmlCodeContext = {
    question: "Aktivitätsdiagramm des Codes",
    code: input.code,
    entryFile,
    board: input.board ?? "uno",
    headers: Object.fromEntries((input.headers ?? []).map(({ name, content }) => [name, content])),
  };
  const read = readUmlSourcesDetailed(context, { sketchPreprocessing: true });
  if (!("docs" in read)) {
    const problem: CodeActivityProblem = read.problem ?? { reason: "syntax", file: entryFile };
    return { ok: false, problem: withinSchema(problem), targets: [SKETCH_TARGET] };
  }
  const docs = read.docs;
  const project: Project = { context, docs, entryFile, language: input.language ?? "de", functions: topLevelFunctions(docs) };
  const targets = listTargets(project);
  const made = target.kind === "sketch" ? sketchProposal(project) : functionProposal(project, target);
  if ("problem" in made) return { ok: false, problem: withinSchema(made.problem), targets };
  return { ok: true, proposal: made.proposal, exportOptions: made.options, targets };
}
