import { z } from "./zod";
import { TUTOR_DIAGNOSTIC_REASONS } from "./tutor-diagnostic-vocabulary";
import { boundedArray } from "./bounded-array";
import { INPUT_LIMITS } from "./input-limits";
import { boardIdSchema } from "./boards";
import {
  tutorFocusProgressSchema,
  tutorLearnerInputSchema,
  tutorLearningPhaseSchema,
  tutorQuestionKindSchema,
  tutorQuestionOutcomeSchema,
  tutorResponseStyleSchema,
  tutorStrategySourceSchema,
} from "./tutor";
import { tutorDiagnosticEventSchema } from "./tutor-diagnostics";
import { tutorReferenceUnavailableReasonSchema } from "./tutor-support";

/**
 * The local Tutor review capture (LearningQuestions 12.7): what one Tutor test run asked, answered, rated,
 * replaced and showed, with the code each request sent. The server adds drafts and decisions in a separate
 * `review` block; the browser keeps the run in RAM and exports it with one copy action.
 */
export const TUTOR_REVIEW_FORMAT = "unosim-tutor-review";
export const TUTOR_REVIEW_FORMAT_VERSION = 1;

const KIB = 1024;
const MIB = 1024 * KIB;
export const TUTOR_REVIEW_LIMITS = {
  runs: 3,
  runBytes: 8 * MIB,
  totalBytes: 24 * MIB,
  requestAttempts: 100,
  contexts: 16,
  contextBytes: 2 * MIB,
  serverBlockBytes: 128 * KIB,
  serverEntries: 64,
  /** Kept free in every run for the closing status, counts and reasons. */
  closingReserveBytes: 16 * KIB,
  factsChars: 32 * KIB,
  /** Server rule sets kept per run besides the client's own; a further one is reported as missing. */
  guidanceSets: 16,
} as const;

export const TUTOR_REVIEW_REDACTED = "[REDACTED-CREDENTIAL]";

/** Why a question the learner received differs from the provider's draft, set where the service decides. */
export const TUTOR_REVIEW_TRIGGERS = [
  "planner-question",
  "repetition-fallback",
  "retain-open-question",
  "planned-question-rejected",
  "non-learning-fallback",
  "assisted-question-left",
] as const;
export const tutorReviewTriggerSchema = z.enum(TUTOR_REVIEW_TRIGGERS);
export type TutorReviewTrigger = z.infer<typeof tutorReviewTriggerSchema>;

export const TUTOR_REVIEW_INCOMPLETE_REASONS = [
  "capture-started-late",
  "capture-disabled",
  "capture-limit",
  "server-review-unavailable",
  "review-invalid",
  "request-aborted",
  "capture-cleared",
  "server-review-truncated",
] as const;
export const tutorReviewIncompleteReasonSchema = z.enum(
  TUTOR_REVIEW_INCOMPLETE_REASONS,
);

const text = (max: number) => z.string().check(z.maxLength(max));
/** The most characters a redacted text of at most `max` characters can have (see `redactTutorReviewText`). */
export const tutorReviewRedactedChars = (max: number): number =>
  max * TUTOR_REVIEW_REDACTED.length;
/**
 * A text after redaction, in every contract that carries one: server collector, transport, store and export.
 * Nothing is cut; the bound follows from the original limit.
 */
const redacted = (max: number) => z.string().check(z.maxLength(tutorReviewRedactedChars(max)));
const QUESTION_CHARS = 2_000;
const FEEDBACK_CHARS = INPUT_LIMITS.tutor.maxFeedbackChars;
const MERMAID_CHARS = 12_000;

const draftEntrySchema = z.strictObject({
    kind: z.literal("draft"),
    attempt: z.number().check(z.int(), z.gte(0), z.lte(1_000)),
    responseStyle: z.optional(tutorResponseStyleSchema),
    question: z.optional(redacted(QUESTION_CHARS)),
    feedback: z.optional(redacted(FEEDBACK_CHARS)),
    answerRating: z.optional(z.number().check(z.int(), z.gte(1), z.lte(5))),
    topic: z.optional(redacted(120)),
    difficulty: z.optional(z.number().check(z.int(), z.gte(1), z.lte(100))),
    mermaid: z.optional(redacted(MERMAID_CHARS)),
  });

const decisionEntrySchema = z.strictObject({
    kind: z.literal("decision"),
    trigger: tutorReviewTriggerSchema,
    /** The question before and after this decision, where the decision replaced it. */
    before: z.optional(redacted(QUESTION_CHARS)),
    after: z.optional(redacted(QUESTION_CHARS)),
  });

const outcomeEntrySchema = z.strictObject({
    kind: z.literal("outcome"),
    followUpSource: z.enum(["planner", "provider", "application-fallback"]),
    retained: z.optional(z.boolean()),
    withoutProvider: z.optional(z.boolean()),
    question: redacted(QUESTION_CHARS),
    graphic: z.enum(["kept", "discarded", "none"]),
  });

const classificationEntrySchema = z.strictObject({
    kind: z.literal("classification"),
    learnerInput: tutorLearnerInputSchema,
  });

const factsEntrySchema = z.strictObject({
    kind: z.literal("facts"),
    /** The deterministic sketch facts the prompt used, as JSON text; omitted with a reason when too large. */
    json: z.optional(redacted(TUTOR_REVIEW_LIMITS.factsChars)),
    omitted: z.optional(z.literal("too-large")),
  });

const replayEntrySchema = z.strictObject({
    kind: z.literal("replay"),
    reason: z.literal("support-cache"),
  });

export const tutorReviewDiagramSchema = z.strictObject({
    profile: z.literal("uml1-classic-v1"),
    kind: z.enum(["activity", "class", "sequence"]),
    purpose: redacted(320),
    proposalJson: redacted(16 * KIB),
    rendererRevision: z.optional(redacted(160)),
  });
const umlEntrySchema = z.strictObject({
    kind: z.literal("uml"),
    profile: z.literal("uml1-classic-v1"),
    state: z.enum(["provided", "not-useful", "unavailable", "rejected"]),
    question: redacted(QUESTION_CHARS),
    promptRevision: z.literal("tutor-uml1-classic-v1-r3"),
    rendererRevision: z.string().check(z.minLength(1), z.maxLength(160)),
    reason: z.optional(z.enum(TUTOR_DIAGNOSTIC_REASONS)),
    proposalJson: z.optional(redacted(16 * KIB)),
  });
export const tutorReviewServerEntrySchema = z.discriminatedUnion("kind", [
  draftEntrySchema,
  decisionEntrySchema,
  outcomeEntrySchema,
  classificationEntrySchema,
  factsEntrySchema,
  replayEntrySchema,
  umlEntrySchema,
]);
export type TutorReviewServerEntry = z.infer<
  typeof tutorReviewServerEntrySchema
>;

/** The rating and difficulty texts of one guidance revision, as the Tutor used them. */
const guidanceTextsSchema = z.strictObject({
    ratingRubric: text(4_000),
    difficultyGuidance: text(4_000),
  });

const promptRevisionSchema = z.strictObject({
    id: z.string().check(z.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/)),
    templateDigest: z.string().check(z.regex(/^[a-f0-9]{64}$/)),
  });

/** The server's `review` block of one request; it is attached to the outgoing response copy only. */
export const tutorReviewEnvelopeSchema = z.strictObject({
    version: z.literal(1),
    traceId: z.uuid(),
    requestId: z.uuid(),
    operation: z.enum(["question", "answer", "support", "models"]),
    promptRevision: promptRevisionSchema,
    guidanceRevision: z.string().check(z.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/)),
    /** The texts of `guidanceRevision`, so a review keeps the rules each request was rated with. */
    guidance: guidanceTextsSchema,
    entries: boundedArray(
      tutorReviewServerEntrySchema,
      TUTOR_REVIEW_LIMITS.serverEntries,
    ),
    dropped: z.number().check(z.int(), z.gte(0), z.lte(1_000_000)),
    sanitized: z.number().check(z.int(), z.gte(0), z.lte(1_000_000)),
  });
export type TutorReviewEnvelope = z.infer<typeof tutorReviewEnvelopeSchema>;

// ---- Export ------------------------------------------------------------------------------------

const isoTime = z.iso.datetime();
const id = z.uuid();

const contextSchema = z.strictObject({
    contextId: id,
    board: z.optional(boardIdSchema),
    entryFile: z.optional(redacted(INPUT_LIMITS.compile.maxHeaderNameChars)),
    code: redacted(INPUT_LIMITS.compile.maxCodeChars),
    headers: boundedArray(
      z.strictObject({
          name: redacted(INPUT_LIMITS.compile.maxHeaderNameChars),
          content: redacted(INPUT_LIMITS.compile.maxHeaderContentChars),
        }),
      INPUT_LIMITS.compile.maxHeaders,
    ),
  });

const historyTurnSchema = z.strictObject({
    question: redacted(QUESTION_CHARS),
    answer: redacted(INPUT_LIMITS.tutor.maxAnswerChars),
    feedback: z.optional(redacted(FEEDBACK_CHARS)),
    answerRating: z.optional(z.number().check(z.int(), z.gte(1), z.lte(5))),
    responseStyle: z.optional(tutorResponseStyleSchema),
  });

/**
 * A history entry kept verbatim: answered before the run began (`before-capture`), or matching more than one
 * recorded step so that no single step can stand for it (`ambiguous`).
 */
const importedHistorySchema = z.strictObject({ ...historyTurnSchema.shape, importId: id, reason: z.enum(["before-capture", "ambiguous"]) });

const historyRefSchema = z.union([
  z.strictObject({ stepId: id }),
  z.strictObject({ importId: id }),
]);

const requestSchema = z.strictObject({
    endpoint: z.enum(["question", "dialog", "support", "models"]),
    action: z.optional(z.enum(["clarify", "hint", "reveal", "skip"])),
    askedQuestion: z.optional(redacted(QUESTION_CHARS)),
    answer: z.optional(redacted(INPUT_LIMITS.tutor.maxAnswerChars)),
    difficulty: z.optional(z.number().check(z.int(), z.gte(1), z.lte(100))),
    requestedModel: z.optional(redacted(128)),
    graphicsProfile: z.optional(z.literal("uml1-classic-v1")),
    courseContent: z.optional(z.strictObject({
        repository: redacted(200),
        ref: redacted(200),
        revision: redacted(64),
        exampleId: z.optional(redacted(128)),
      })),
    continuesCourseSession: z.boolean(),
    history: boundedArray(historyRefSchema, 64),
  });

const referenceSchema = z.union([
  z.strictObject({
      status: z.literal("available"),
      answer: redacted(300),
      explanation: redacted(1_500),
      assumptions: z.optional(boundedArray(redacted(160), 6)),
    }),
  z.strictObject({
      status: z.literal("unavailable"),
      reason: tutorReferenceUnavailableReasonSchema,
    }),
]);

const learningSchema = z.strictObject({
    topicId: z.optional(redacted(64)),
    conceptId: z.optional(redacted(64)),
    questionId: z.optional(redacted(64)),
    indicatorId: z.optional(redacted(64)),
    questionKind: z.optional(tutorQuestionKindSchema),
    strategyId: z.optional(redacted(64)),
    strategySource: z.optional(tutorStrategySourceSchema),
    contentRevision: z.optional(redacted(64)),
    learningPhase: z.optional(tutorLearningPhaseSchema),
  });

const focusProgressSchema = z.strictObject({
    state: tutorFocusProgressSchema.shape.state,
    understoodAreas: z.number().check(z.int(), z.gte(0), z.lte(8)),
    totalAreas: z.number().check(z.int(), z.gte(1), z.lte(8)),
    openAreas: boundedArray(redacted(160), 8),
  });

const responseSchema = z.strictObject({
    responseStyle: z.optional(tutorResponseStyleSchema),
    question: z.optional(redacted(QUESTION_CHARS)),
    feedback: z.optional(redacted(FEEDBACK_CHARS)),
    answerRating: z.optional(z.number().check(z.int(), z.gte(1), z.lte(5))),
    learnerInput: z.optional(tutorLearnerInputSchema),
    questionStatus: z.optional(z.enum(["open", "closed"])),
    topic: z.optional(redacted(120)),
    difficulty: z.optional(z.number().check(z.int(), z.gte(1), z.lte(100))),
    mermaid: z.optional(redacted(MERMAID_CHARS)),
    graphicStatus: z.optional(z.enum(["provided", "unavailable", "not-useful"])),
    diagram: z.optional(tutorReviewDiagramSchema),
    model: z.optional(redacted(128)),
    explanation: z.optional(redacted(FEEDBACK_CHARS)),
    reference: z.optional(referenceSchema),
    /** The question a skip moved to, with everything the learning area shows of it. */
    next: z.optional(z.strictObject({
        question: redacted(QUESTION_CHARS),
        feedback: z.optional(redacted(FEEDBACK_CHARS)),
        topic: z.optional(redacted(120)),
        difficulty: z.optional(z.number().check(z.int(), z.gte(1), z.lte(100))),
        mermaid: z.optional(redacted(MERMAID_CHARS)),
        graphicStatus: z.optional(z.enum(["provided", "unavailable", "not-useful"])),
        diagram: z.optional(tutorReviewDiagramSchema),
        learning: z.optional(learningSchema),
        focusProgress: z.optional(focusProgressSchema),
      })),
    completed: z.optional(z.boolean()),
    learning: z.optional(learningSchema),
    support: z.optional(z.strictObject({
        answerAttempts: z.number().check(z.int(), z.gte(0), z.lte(1_000)),
        clarifications: z.number().check(z.int(), z.gte(0), z.lte(1_000)),
        canRevealReference: z.boolean(),
        canSkip: z.boolean(),
        referenceShown: z.boolean(),
        outcome: z.optional(tutorQuestionOutcomeSchema),
      })),
    focusProgress: z.optional(focusProgressSchema),
  });

const serverSchema = z.strictObject({
    status: z.enum(["received", "unavailable", "invalid", "disabled"]),
    promptRevision: z.optional(promptRevisionSchema),
    /** A revision code, checked like in the envelope; not redacted. */
    guidanceRevision: z.optional(z.string().check(z.regex(/^[a-z0-9][a-z0-9.-]{0,63}$/))),
    entries: boundedArray(
      tutorReviewServerEntrySchema,
      TUTOR_REVIEW_LIMITS.serverEntries,
    ),
    dropped: z.optional(z.number().check(z.int(), z.gte(0))),
    sanitized: z.optional(z.number().check(z.int(), z.gte(0))),
  });

export const TUTOR_REVIEW_STEP_KINDS = [
  "question",
  "answer",
  "support",
  "models",
  "held",
  "displayed",
  "reset",
  "rating-summary",
] as const;

const stepSchema = z.strictObject({
    stepId: id,
    sequence: z.number().check(z.int(), z.gte(1)),
    at: isoTime,
    kind: z.enum(TUTOR_REVIEW_STEP_KINDS),
    status: z.enum([
      "open",
      "completed",
      "failed",
      "aborted",
      "discarded",
      "recorded",
    ]),
    /** Steps of the same learner action share a trace; a retry is another attempt of it. */
    traceId: z.optional(id),
    requestId: z.optional(id),
    attempt: z.optional(z.number().check(z.int(), z.gte(1))),
    relatesTo: z.optional(id),
    contextId: z.optional(id),
    request: z.optional(requestSchema),
    response: z.optional(responseSchema),
    server: z.optional(serverSchema),
    failure: z.optional(z.strictObject({
        httpStatus: z.optional(z.number().check(z.int())),
        code: z.optional(redacted(64)),
      })),
    note: z.optional(z.enum(["late-result-discarded", "replayed", "rating-summary"])),
    ratingSummary: z.optional(z.strictObject({
        average: z.nullable(z.number().check(z.gte(1), z.lte(5))),
        count: z.number().check(z.int(), z.gte(0)),
        window: text(64),
      })),
    events: boundedArray(tutorDiagnosticEventSchema, 256),
  });

export const tutorReviewExportSchema = z.strictObject({
    format: z.literal(TUTOR_REVIEW_FORMAT),
    formatVersion: z.literal(TUTOR_REVIEW_FORMAT_VERSION),
    runId: id,
    exportedAt: isoTime,
    startedAt: isoTime,
    endedAt: z.optional(isoTime),
    appRevision: text(64),
    capture: z.strictObject({
        status: z.enum(["recording", "stopped", "finished"]),
        complete: z.boolean(),
        incompleteReasons: boundedArray(
          tutorReviewIncompleteReasonSchema,
          TUTOR_REVIEW_INCOMPLETE_REASONS.length,
        ),
        stoppedReason: z.optional(tutorReviewIncompleteReasonSchema),
        sanitizedTexts: z.number().check(z.int(), z.gte(0)),
        notCapturedActions: z.number().check(z.int(), z.gte(0)),
        openSteps: z.number().check(z.int(), z.gte(0)),
        requestAttempts: z.number().check(z.int(), z.gte(0)),
      }),
    legend: z.strictObject({
        guidanceRevision: text(64),
        confirmation: z.enum([
          "confirmed-by-server",
          "differs-from-server",
          "client-only",
        ]),
        ratingRubric: text(4_000),
        difficultyGuidance: text(4_000),
        /** Rule sets the server reported that differ from the client's texts above; steps name theirs by revision. */
        serverSets: boundedArray(
          z.strictObject({
              guidanceRevision: text(64),
              ratingRubric: redacted(4_000),
              difficultyGuidance: redacted(4_000),
            }),
          TUTOR_REVIEW_LIMITS.guidanceSets,
        ),
        /**
         * Revisions steps name whose texts were not kept at the limit; the run is then incomplete. Each request
         * names at most one revision, so the request limit bounds this list and no revision is ever left out.
         */
        missingServerSets: boundedArray(
          text(64),
          TUTOR_REVIEW_LIMITS.requestAttempts,
        ),
      }),
    contexts: boundedArray(contextSchema, TUTOR_REVIEW_LIMITS.contexts),
    importedHistory: boundedArray(importedHistorySchema, 64),
    steps: boundedArray(stepSchema, 10_000),
  });
export type TutorReviewExport = z.infer<typeof tutorReviewExportSchema>;
export type TutorReviewStep = TutorReviewExport["steps"][number];
export type TutorReviewContext = TutorReviewExport["contexts"][number];
export type TutorReviewHistoryRef = z.infer<typeof historyRefSchema>;
export type TutorReviewImportedTurn = z.infer<typeof importedHistorySchema>;
export type TutorReviewGuidanceSet =
  TutorReviewExport["legend"]["serverSets"][number];

// ---- Secret redaction -------------------------------------------------------------------------

/**
 * The spellings of a credential that may appear in a text: as given, trimmed, JSON-escaped and URL-encoded.
 * Every accepted credential counts, however short: a short test key may also hide an ordinary word, which is
 * the lesser harm than keeping a secret.
 */
function credentialSpellings(credential: string | undefined): string[] {
  const trimmed = credential?.trim() ?? "";
  if (trimmed.length === 0) return [];
  const spellings = new Set([
    credential!,
    trimmed,
    JSON.stringify(trimmed).slice(1, -1),
    encodeURIComponent(trimmed),
  ]);
  return [...spellings].sort((a, b) => b.length - a.length);
}

/** The [start, end) spans of every marker in `text`; markers cannot overlap, `[` and `]` occur only at their ends. */
function markerSpans(text: string): Array<readonly [number, number]> {
  const spans: Array<readonly [number, number]> = [];
  for (
    let index = text.indexOf(TUTOR_REVIEW_REDACTED);
    index >= 0;
    index = text.indexOf(
      TUTOR_REVIEW_REDACTED,
      index + TUTOR_REVIEW_REDACTED.length,
    )
  ) {
    spans.push([index, index + TUTOR_REVIEW_REDACTED.length]);
  }
  return spans;
}

/** Whether a spelling still occurs anywhere except entirely inside a marker. */
function exposes(text: string, spellings: readonly string[]): boolean {
  const spans = markerSpans(text);
  return spellings.some((spelling) => {
    let span = 0;
    for (
      let index = text.indexOf(spelling);
      index >= 0;
      index = text.indexOf(spelling, index + 1)
    ) {
      while (span < spans.length && spans[span][1] <= index) span++;
      const inside =
        span < spans.length &&
        spans[span][0] <= index &&
        index + spelling.length <= spans[span][1];
      if (!inside) return true;
    }
    return false;
  });
}

/**
 * Replaces every known spelling of the credential in `value`; `count` is the number of replacements.
 *
 * Markers already in the text are left alone, so redacting a redacted text changes nothing: the server's
 * redaction, the browser's own pass and any later pass give the same result. Each replaced spelling has at
 * least one character and becomes one marker, so the result has at most `TUTOR_REVIEW_REDACTED.length` times
 * the characters of `value` (see `tutorReviewRedactedChars`). Where a spelling would still show across a
 * marker's edge, the whole text becomes one marker, counted as one more replacement.
 */
export function redactTutorReviewText(
  value: string,
  credential: string | undefined,
): { readonly text: string; readonly count: number } {
  const spellings = credentialSpellings(credential);
  if (spellings.length === 0) return { text: value, count: 0 };
  let text = value;
  let count = 0;
  for (const spelling of spellings) {
    text = text
      .split(TUTOR_REVIEW_REDACTED)
      .map((piece) => {
        const parts = piece.split(spelling);
        count += parts.length - 1;
        return parts.join(TUTOR_REVIEW_REDACTED);
      })
      .join(TUTOR_REVIEW_REDACTED);
  }
  if (exposes(text, spellings))
    return { text: TUTOR_REVIEW_REDACTED, count: count + 1 };
  return { text, count };
}

/**
 * Redacts the free content of a server entry that already passed its schema. Kind and fixed codes (response
 * style, classification, trigger, source, graphic status, omission and replay reasons) keep their checked
 * values: a credential that happens to spell a public code takes nothing secret from a content field.
 */
export function redactTutorReviewServerEntry(
  entry: TutorReviewServerEntry,
  credential: string | undefined,
): { readonly value: TutorReviewServerEntry; readonly count: number } {
  let count = 0;
  const free = <T extends string | undefined>(value: T): T => {
    if (value === undefined) return value;
    const redacted = redactTutorReviewText(value, credential);
    count += redacted.count;
    return redacted.text as T;
  };
  const value = ((): TutorReviewServerEntry => {
    switch (entry.kind) {
      case "draft":
        return {
          ...entry,
          question: free(entry.question),
          feedback: free(entry.feedback),
          topic: free(entry.topic),
          mermaid: free(entry.mermaid),
        };
      case "decision":
        return {
          ...entry,
          before: free(entry.before),
          after: free(entry.after),
        };
      case "outcome":
        return { ...entry, question: free(entry.question) };
      case "uml":
        return {
          ...entry,
          question: free(entry.question),
          proposalJson: free(entry.proposalJson),
        };
      case "facts":
        return { ...entry, json: free(entry.json) };
      case "classification":
      case "replay":
        return entry;
    }
  })();
  // Optional fields stay absent instead of appearing as undefined.
  return {
    value: Object.fromEntries(
      Object.entries(value).filter(([, item]) => item !== undefined),
    ) as TutorReviewServerEntry,
    count,
  };
}

/**
 * Redacts every string inside a JSON-like value. Only for values made entirely of free content (code
 * contexts without their board, course identifiers, rule texts); values with fixed codes use a typed
 * selection of their content fields instead.
 */
export function redactTutorReviewValue<T>(
  value: T,
  credential: string | undefined,
): { readonly value: T; readonly count: number } {
  if (credentialSpellings(credential).length === 0) return { value, count: 0 };
  let count = 0;
  const visit = (item: unknown): unknown => {
    if (typeof item === "string") {
      const redacted = redactTutorReviewText(item, credential);
      count += redacted.count;
      return redacted.text;
    }
    if (Array.isArray(item)) return item.map(visit);
    if (item !== null && typeof item === "object") {
      return Object.fromEntries(
        Object.entries(item).map(([key, entry]) => [key, visit(entry)]),
      );
    }
    return item;
  };
  return { value: visit(value) as T, count };
}
