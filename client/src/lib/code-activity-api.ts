import { parseApiError } from "@shared/api-error";
import {
  codeActivityResponseSchema,
  type CodeActivityProblem,
  type CodeActivityTarget,
  type CodeActivityTargetInfo,
} from "@shared/code-activity";
import type { TutorUmlImage } from "@shared/tutor-uml";
import type { BoardId } from "@shared/boards";
import { tutorLanguageRequestField } from "@/lib/tutor-language";
import { acceptTutorUmlImage } from "@/lib/tutor-uml-image";

export type CodeActivityResult =
  | { readonly kind: "diagram"; readonly image: TutorUmlImage; readonly targets: readonly CodeActivityTargetInfo[] }
  | { readonly kind: "unsupported"; readonly message: string; readonly targets: readonly CodeActivityTargetInfo[] }
  | { readonly kind: "error"; readonly message: string; readonly retryAfterSeconds?: number };

/** The project a diagram is drawn for; the same fields as the Tutor's sketch. */
interface ProjectSketch {
  readonly code: string;
  readonly headers?: readonly { readonly name: string; readonly content: string }[];
  readonly entryFile?: string;
  readonly board?: BoardId;
}

const UNREACHABLE = "The server could not be reached.";
const INVALID_DIAGRAM = "The server sent an invalid diagram.";
const GENERIC_FAILURE = "The diagram could not be drawn.";

/** The request body: only the fields that are set, like the Tutor's sketch fields, and the Tutor language. */
function requestBody({ code, headers, entryFile, board }: ProjectSketch, target: CodeActivityTarget): string {
  return JSON.stringify({
    code,
    ...(headers?.length ? { headers } : {}),
    ...(entryFile ? { entryFile } : {}),
    ...(board ? { board } : {}),
    target,
    ...tutorLanguageRequestField(),
  });
}

/** `line 3` in the main file, `util.h, line 3` in another one; nothing when the server named no line. */
function placeOf({ file, line }: CodeActivityProblem, entryFile: string): string | undefined {
  if (line === undefined) return undefined;
  return file === undefined || file === entryFile ? `line ${line}` : `${file}, line ${line}`;
}

type Wording = (problem: CodeActivityProblem) => string;
const UNSUPPORTED_STATEMENT: Readonly<Record<string, Wording>> = {
  "return-not-last": () => "code after this return never runs. Remove it and draw again.",
  "too-long": () => "this statement is too long for one diagram node.",
  "empty-loop": () => "a loop without a condition or without a body cannot be shown.",
  "empty-statement": () => "an empty statement (;) cannot be shown.",
  unreachable: () => "this code never runs, because every path before it returns.",
};
const NESTED_RETURN: Readonly<Record<string, string>> = {
  "in-callback": "a return inside a branch or loop of setup() or loop() cannot be shown yet.",
  "in-loop": "a return inside a loop cannot be shown yet.",
};
/** What is wrong, without the place (that is put in front of it). */
function wording(problem: CodeActivityProblem): string {
  switch (problem.reason) {
    case "syntax": return "the code has a syntax error. Fix it and draw again.";
    case "preprocessor": return "this preprocessor line cannot be drawn. Only constants such as #define LED 13 and library includes such as #include <Servo.h> are supported.";
    case "runtime-override": return `the sketch defines ${problem.name ?? "a function"}(), which changes how setup() and loop() run.`;
    case "callback-reference": return "setup or loop is used as a value; the diagram cannot follow that.";
    case "unsupported-statement":
      return (UNSUPPORTED_STATEMENT[problem.detail ?? ""] ?? (() => `${problem.statement ?? "this statement"} cannot be shown in an activity diagram yet.`))(problem);
    case "nested-return": return NESTED_RETURN[problem.detail ?? ""] ?? NESTED_RETURN["in-callback"];
    default: return "";
  }
}
const WITHOUT_PLACE: Readonly<Partial<Record<CodeActivityProblem["reason"], string>>> = {
  "missing-callbacks": "The main file needs exactly one void setup() and one void loop().",
  "unsupported-board": "Activity diagrams are available for Arduino UNO, Nano and Mega 2560.",
  "too-large": "The diagram is too large. Choose a single function or shorten the code.",
  "target-missing": "The selected function no longer exists. Choose another one.",
};

/** The sentence a learner reads for a problem the server found in the code. */
export function describeCodeActivityProblem(problem: CodeActivityProblem, entryFile: string): string {
  const fixed = WITHOUT_PLACE[problem.reason];
  if (fixed) return fixed;
  const place = placeOf(problem, entryFile);
  const text = wording(problem);
  if (place) return `${place}: ${text}`;
  return text.charAt(0).toUpperCase() + text.slice(1);
}

async function failure(response: Response): Promise<CodeActivityResult> {
  const parsed = parseApiError(await response.json().catch(() => undefined));
  const retry = parsed?.retryAfterSeconds;
  return { kind: "error", message: parsed?.message || GENERIC_FAILURE, ...(retry === undefined ? {} : { retryAfterSeconds: retry }) };
}

/** Asks the server to draw `target` of the sketch. Null when the request was aborted. */
export async function fetchCodeActivityDiagram(sketch: ProjectSketch, target: CodeActivityTarget, signal: AbortSignal): Promise<CodeActivityResult | null> {
  let response: Response;
  try {
    response = await fetch("/api/uml/activity", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: requestBody(sketch, target),
      signal,
    });
  } catch {
    return signal.aborted ? null : { kind: "error", message: UNREACHABLE };
  }
  if (!response.ok) return failure(response);
  let body: unknown;
  try { body = await response.json(); } catch { return signal.aborted ? null : { kind: "error", message: INVALID_DIAGRAM }; }
  if (signal.aborted) return null;
  const parsed = codeActivityResponseSchema.safeParse(body);
  if (!parsed.success) return { kind: "error", message: INVALID_DIAGRAM };
  const { targets } = parsed.data;
  if (parsed.data.status === "unsupported")
    return { kind: "unsupported", message: describeCodeActivityProblem(parsed.data.problem, sketch.entryFile ?? "sketch.ino"), targets };
  return acceptTutorUmlImage(parsed.data.image, 0)
    ? { kind: "diagram", image: parsed.data.image, targets }
    : { kind: "error", message: INVALID_DIAGRAM };
}
