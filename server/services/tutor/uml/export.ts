import type { TutorLanguage } from "@shared/tutor-language";
import type {
  UmlActivityStep,
  UmlClassProposal,
  UmlExcerptActivityProposal,
  UmlSequenceProposal,
  ValidUmlProposal,
} from "@shared/tutor-uml";
/** Every syntax/Creole-significant character is a Unicode literal, never a directive. */
function literalCharacter(char: string): string {
  if (/[\p{L}\p{N} ]/u.test(char)) return char;
  if (char === "\n") return String.raw`\n`;
  return `<U+${char.codePointAt(0)!.toString(16).toUpperCase().padStart(4, "0")}>`;
}
function literal(value: string): string {
  return [...value].map(literalCharacter).join("");
}
/** The fixed texts of an activity diagram. German is the Tutor's; English is for the editor's diagrams. */
const ACTIVITY_LABELS = {
  de: {
    otherwise: "sonst",
    always: "immer",
    arduinoTitle: "Ausschnitt: Arduino setup/loop",
    excerptTitle: "Ausschnitt",
    errorTitle: "Ausschnitt mit einem eingebauten Fehler",
    line: (line: number) => `Zeile ${line}`,
    lines: (from: number, to: number) => `Zeilen ${from} bis ${to}`,
    goesOn: (line: number) => `weiter nach Zeile ${line}`,
  },
  en: {
    otherwise: "else",
    always: "always",
    arduinoTitle: "Excerpt: Arduino setup/loop",
    excerptTitle: "Excerpt",
    errorTitle: "Excerpt with one built-in error",
    line: (line: number) => `Line ${line}`,
    lines: (from: number, to: number) => `Lines ${from} to ${to}`,
    goesOn: (line: number) => `continues after line ${line}`,
  },
} as const;
type ActivityLabels = (typeof ACTIVITY_LABELS)[TutorLanguage];
export interface UmlExportOptions {
  /** Replaces the variant's title (the Arduino view's "Ausschnitt: …"; a function has none). Only the editor sets it. */
  readonly title?: string;
  /** Language of the fixed labels; German when not set, as the Tutor's graphics are. */
  readonly language?: TutorLanguage;
  /**
   * A function's return ends its path, as in an excerpt: own final node while sibling paths go on, merge
   * diamonds into one final node when every branch of the last decision returns. Only the editor sets it.
   */
  readonly returnsEndPaths?: boolean;
}
const preamble = [
  "@startuml",
  "!pragma layout smetana",
  "skinparam backgroundColor #FFFFFF",
  "skinparam defaultFontName DejaVu Sans",
  "skinparam defaultFontSize 14",
  "skinparam shadowing false",
  "skinparam monochrome true",
  "skinparam classBackgroundColor #FFFFFF",
  "skinparam participantBackgroundColor #FFFFFF",
];
/**
 * UML notation: the decision node stays empty, each outgoing edge carries its guard in brackets, and the
 * edge taken otherwise is `[sonst]`. Both edges rejoin in a merge node. A decision is a two-case `switch`:
 * unlike `if`, it gives an empty branch its own column, so no guard is drawn across the other branch's edge.
 * In an excerpt a return leaves the function. When every branch of a decision ends in a return, the branches
 * join in merge nodes before one final node. When only some do, a returning path ends in its own final node,
 * and as `switch` would still draw a merge node with a single incoming edge there, such a decision is an `if`.
 */
const isReturn = (step: UmlActivityStep): boolean => step.type === "action" && /^return\b/.test(step.code.trim());
function containsReturn(steps: readonly UmlActivityStep[]): boolean {
  return steps.some((step) => {
    if (step.type === "action") return isReturn(step);
    return step.type === "decision" ? containsReturn(step.whenTrue) || containsReturn(step.whenFalse) : containsReturn(step.body);
  });
}
/** Whether a path through `steps` can reach their end, i.e. not every path leaves by a return. */
export function reachesEnd(steps: readonly UmlActivityStep[]): boolean {
  return steps.every((step) => {
    if (step.type === "decision") return reachesEnd(step.whenTrue) || reachesEnd(step.whenFalse);
    return !isReturn(step);
  });
}
/**
 * Whether every path through `steps` leaves by a return at its very end: the last step is a return or a
 * decision whose branches both end so, and no earlier step returns.
 */
function endsInReturn(steps: readonly UmlActivityStep[]): boolean {
  const last = steps.at(-1);
  if (last === undefined || containsReturn(steps.slice(0, -1))) return false;
  if (last.type === "action") return isReturn(last);
  return last.type === "decision" && endsInReturn(last.whenTrue) && endsInReturn(last.whenFalse);
}
function activity(steps: readonly UmlActivityStep[], excerpt: boolean, labels: ActivityLabels): string[] {
  // Returns that end a decision's branches join in merge nodes and leave through one final node.
  if (excerpt && steps.at(-1)?.type === "decision" && endsInReturn(steps)) return [...activity(steps, false, labels), "stop"];
  return steps.flatMap((step) => {
    if (step.type === "action")
      // In an excerpt a return leaves the enclosing function: its path ends here and does not join the others.
      return excerpt && isReturn(step)
        ? [`:${literal(step.code)};`, "stop"]
        : [`:${literal(step.code)};`];
    if (step.type === "decision" && excerpt && !(reachesEnd(step.whenTrue) && reachesEnd(step.whenFalse)))
      return [
        `if () then ([${literal(step.condition)}])`,
        ...activity(step.whenTrue, excerpt, labels),
        `else ([${labels.otherwise}])`,
        ...activity(step.whenFalse, excerpt, labels),
        "endif",
      ];
    if (step.type === "decision")
      return [
        "switch ()",
        `case ([${literal(step.condition)}])`,
        ...activity(step.whenTrue, excerpt, labels),
        `case ([${labels.otherwise}])`,
        ...activity(step.whenFalse, excerpt, labels),
        "endswitch",
      ];
    return [
      `while () is ([${literal(step.condition)}])`,
      ...activity(step.body, excerpt, labels),
      `endwhile ([${labels.otherwise}])`,
    ];
  });
}
const lines = ({ startLine, endLine }: { readonly startLine: number; readonly endLine: number }, labels: ActivityLabels): string =>
  startLine === endLine ? labels.line(startLine) : labels.lines(startLine, endLine);
/** The regular path of an excerpt goes on after its last line: a connector, not the program's end. */
function goesOn(proposal: UmlExcerptActivityProposal, labels: ActivityLabels): string[] {
  const note = literal(labels.goesOn(proposal.scope.endLine));
  return ["(A)", `note right: ${note}`, "detach"];
}
/**
 * The way back leaves the decision to the right, carrying its guard, and turns up in the middle of its node;
 * a node narrower than twice the guard would turn up through the guard's text. Invisible no-break spaces at
 * the end of its last line widen it (in characters, the measure the layout's font roughly keeps).
 */
function wideEnough(text: string, guard: string): string {
  const lines = text.split("\n");
  const needed = 2 * (guard.length + 2) + 8;
  const widest = Math.max(...lines.map((line) => line.length));
  return widest >= needed ? text : text + "\u00A0".repeat(needed - (lines.at(-1)?.length ?? 0));
}
/**
 * A decision directly in `loop()` with one branch of plain actions ending in `return` (a guard clause): the
 * return starts the next pass, which sets the condition's variables again, so that branch leads back up to
 * the statements that set them, through a merge node before them. The decision is the loop's own condition
 * node, so no node without a choice is drawn; PlantUML allows a single node on that way back, which holds
 * the whole branch. Line numbers stand in notes. Undefined for any other excerpt.
 */
function loopBack(proposal: UmlExcerptActivityProposal, labels: ActivityLabels): string[] | undefined {
  const [decision, ...rest] = proposal.body;
  if (!proposal.enclosing || rest.length > 0 || decision?.type !== "decision") return undefined;
  const branches = [
    [decision.whenTrue, decision.whenFalse, decision.condition, labels.otherwise],
    [decision.whenFalse, decision.whenTrue, labels.otherwise, decision.condition],
  ] as const;
  for (const [back, onward, backGuard, onwardGuard] of branches) {
    const last = back.at(-1);
    const guardClause =
      last !== undefined && isReturn(last) && back.every((step) => step.type === "action") && !containsReturn(back.slice(0, -1));
    if (!guardClause || containsReturn(onward)) continue;
    return [
      "repeat",
      ...proposal.enclosing.inputs.flatMap((input) => [`:${literal(input.code)};`, `note right: ${literal(lines(input.ref, labels))}`]),
      `backward :${literal(wideEnough(back.map((step) => (step.type === "action" ? step.code : "")).join("\n"), backGuard))};`,
      `repeat while () is ([${literal(backGuard)}]) not ([${literal(onwardGuard)}])`,
      ...activity(onward, true, labels),
      ...goesOn(proposal, labels),
    ];
  }
  return undefined;
}
/** `title` lines of the variant; the editor's own title replaces the Tutor's, and is written as literal text. */
const titleLine = (options: UmlExportOptions, tutorTitle: string | undefined): string[] => {
  if (options.title !== undefined) return [`title ${literal(options.title)}`];
  return tutorTitle === undefined ? [] : [`title ${tutorTitle}`];
};
/**
 * setup() and loop() are not actions the sketch executes but the frames the runtime calls, so their statements
 * stand in a partition named after them. smetana puts the name at the top left and the arrow into the frame
 * at the centre of its body: without the padding the arrow runs through the name of a narrow frame. An empty
 * setup() is only the arrow. An empty loop() keeps its frame: without it the back edge hugs the diamonds and
 * runs through the guard.
 */
const FRAME_PADDING = "\u00A0".repeat(14);
const frame = (name: "setup()" | "loop()", body: string[]): string[] =>
  body.length === 0 && name === "setup()" ? [] : [`partition "${literal(name + FRAME_PADDING)}" {`, ...body, "}"];
function activityDiagram(
  proposal: Extract<ValidUmlProposal, { kind: "activity" }>,
  options: UmlExportOptions,
): string[] {
  const labels = ACTIVITY_LABELS[options.language ?? "de"];
  const output = [
    "skinparam conditionEndStyle diamond",
    "skinparam activityBackgroundColor #FFFFFF",
    "skinparam activityBorderColor #202020",
    "start",
  ];
  if ("runtime" in proposal)
    output.push(
      ...titleLine(options, labels.arduinoTitle),
      ...frame("setup()", activity(proposal.setup.body, false, labels)),
      "repeat",
      ...frame("loop()", activity(proposal.loop.body, false, labels)),
      `repeat while () is ([${labels.always}])`,
      "detach",
    );
  else if ("excerpt" in proposal)
    output.push(
      ...titleLine(
        options,
        `${proposal.excerpt === "statement-with-error" ? labels.errorTitle : labels.excerptTitle}: ${labels.lines(proposal.scope.startLine, proposal.scope.endLine)}`,
      ),
      // The excerpt is not the end of the program: its regular path leaves through a connector and goes on
      // after its last line. (An arrow label after `endswitch` is a PlantUML syntax error.) When every path
      // returns, none goes on.
      ...(loopBack(proposal, labels) ?? [...activity(proposal.body, true, labels), ...(reachesEnd(proposal.body) ? goesOn(proposal, labels) : [])]),
    );
  else
    output.push(
      ...titleLine(options, undefined),
      ...(options.returnsEndPaths
        ? [...activity(proposal.body, true, labels), ...(reachesEnd(proposal.body) ? ["stop"] : [])]
        : [...activity(proposal.body, false, labels), "stop"]),
    );
  return output;
}
function visibility(value: string): string {
  if (value === "public") return "+";
  return value === "private" ? "-" : "#";
}
function classDiagram(proposal: UmlClassProposal): string[] {
  const output = ["skinparam classAttributeIconSize 0", "hide circle"];
  const ids = new Map(
    proposal.classes.map((c, index) => [c.name, `C${index}`]),
  );
  for (const klass of proposal.classes) {
    output.push(`class "${literal(klass.name)}" as ${ids.get(klass.name)} {`);
    for (const member of klass.members.filter((m) => m.kind === "attribute"))
      output.push(
        ` ${visibility(member.visibility)}${literal(member.declaration)}`,
      );
    output.push("--");
    for (const member of klass.members.filter((m) => m.kind === "operation"))
      output.push(
        ` ${visibility(member.visibility)}${literal(member.declaration)}`,
      );
    output.push("}");
  }
  for (const relation of proposal.relations)
    output.push(
      relation.kind === "generalization"
        ? `${ids.get(relation.to)} <|-- ${ids.get(relation.from)}`
        : `${ids.get(relation.from)} -- ${ids.get(relation.to)} : Attributtyp`,
    );
  return output;
}
function participantLabel(
  participant: UmlSequenceProposal["participants"][number],
): string {
  return participant.kind === "object"
    ? `${participant.name} : ${participant.className}`
    : `${participant.name} (Ausführungskontext)`;
}
function sequenceDiagram(proposal: UmlSequenceProposal): string[] {
  const output = ["skinparam style strictuml", "hide footbox"];
  const ids = new Map(
    proposal.participants.map((p, index) => [p.name, `P${index}`]),
  );
  for (const participant of proposal.participants)
    output.push(
      `participant "${literal(participantLabel(participant))}" as ${ids.get(participant.name)}`,
    );
  for (const message of proposal.messages)
    output.push(
      `${ids.get(message.from)} ${message.type === "call" ? "->" : "-->"} ${ids.get(message.to)} : ${literal(message.code)}`,
    );
  return output;
}
/** Closed templates: the validated proposal contributes text only, never PlantUML statements or IDs. */
export function exportTutorUml(proposal: ValidUmlProposal, options: UmlExportOptions = {}): string {
  let content: string[];
  if (proposal.kind === "activity") content = activityDiagram(proposal, options);
  else if (proposal.kind === "class") content = classDiagram(proposal);
  else content = sequenceDiagram(proposal);
  return [...preamble, ...content, "@enduml"].join("\n");
}
