import { z } from "./zod";
import { INPUT_LIMITS } from "./input-limits";
import { examplesRefSchema, fullCommitShaSchema, repositorySlugSchema } from "./examples";
import { boundedArray } from "./bounded-array";
import { tutorUmlDiagramSchema } from "./tutor-uml";

export const tutorModelSchema = z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/, "Invalid tutor model identifier"));

export const TUTOR_DIFFICULTY_MIN = 1;
export const TUTOR_DIFFICULTY_MAX = 100;
export const TUTOR_DEFAULT_DIFFICULTY = 30;
export const TUTOR_CONFIGURED_DIFFICULTY_STORAGE_KEY = "unoTutorConfiguredDifficulty";
export const TUTOR_ADAPTIVE_RATING_WINDOW = 4;
export const TUTOR_ADAPTIVE_MIN_STEP = -6;
export const TUTOR_ADAPTIVE_MAX_STEP = 4;

export const tutorDifficultySchema = z.number().check(z.int(), z.gte(TUTOR_DIFFICULTY_MIN), z.lte(TUTOR_DIFFICULTY_MAX));
export type TutorDifficulty = z.infer<typeof tutorDifficultySchema>;

export const tutorAnswerRatingSchema = z.number().check(z.int(), z.gte(1), z.lte(5));
export type TutorAnswerRating = z.infer<typeof tutorAnswerRatingSchema>;

export const TUTOR_RATING_DIFFICULTY_DELTAS: Record<TutorAnswerRating, number> = {
  1: -6,
  2: -3,
  3: 0,
  4: 2,
  5: 4,
};

export const tutorResponseStyleSchema = z.enum(["normal", "philosophical"]);

export const tutorQuestionKindSchema = z.enum(["recall", "concept", "application", "prediction", "transfer"]);
export const tutorLearningPhaseSchema = z.enum(["LEARN", "DEEPEN", "EXPAND"]);
export const tutorStrategySourceSchema = z.enum(["built-in", "repository"]);
export const tutorCourseContentContextSchema = z.strictObject({
  repository: repositorySlugSchema,
  ref: examplesRefSchema,
  revision: fullCommitShaSchema,
  exampleId: z.optional(z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/))),
});
export const tutorCourseContentSessionSchema = z.uuid();
export type TutorCourseContentContext = z.infer<typeof tutorCourseContentContextSchema>;
const tutorLearningMetadataFields = {
  topicId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  conceptId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  questionId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  indicatorId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  questionKind: z.optional(tutorQuestionKindSchema),
  strategyId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  strategySource: z.optional(tutorStrategySourceSchema),
  contentRevision: z.optional(z.string().check(z.regex(/^[a-f0-9]{40}$/i))),
  learningPhase: z.optional(tutorLearningPhaseSchema),
  activeTopicId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
  masteredTopicIds: z.optional(boundedArray(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/)), 64)),
  progressionBlockedReason: z.optional(z.literal("content-exhausted")),
  extensionTargetTopicId: z.optional(z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/))),
};

/**
 * The learner's place in the teacher's focus of an Example: `active` asks its questions, `completed` means
 * every area was understood, `open` that the questions ran out first, `paused` that the sketch no longer
 * fits the focus. The free Tutor answers in all but `active`.
 */
/** An aspect of the sketch the learner can choose to deepen (aspect flow). */
export const tutorAspectIdSchema = z.string().check(z.regex(/^[a-z][a-z0-9-]{0,63}$/));
export const tutorAspectChoiceSchema = z.strictObject({
  id: tutorAspectIdSchema,
  title: z.string().check(z.trim(), z.minLength(1), z.maxLength(160)),
  state: z.enum(["open", "shown", "done"]),
});
export type TutorAspectChoice = z.infer<typeof tutorAspectChoiceSchema>;
/** The learner's choice as a request field: an aspect, `null` to clear it, absent to leave it. */
export const tutorAspectFocusRequestSchema = z.optional(z.nullable(tutorAspectIdSchema));

export const tutorFocusProgressSchema = z.strictObject({
  state: z.enum(["active", "completed", "open", "paused"]),
  understoodAreas: z.number().check(z.int(), z.gte(0), z.lte(8)),
  totalAreas: z.number().check(z.int(), z.gte(1), z.lte(8)),
  openAreas: boundedArray(z.string().check(z.trim(), z.minLength(1), z.maxLength(160)), 8),
});
export type TutorFocusProgress = z.infer<typeof tutorFocusProgressSchema>;

/** Own answer attempts after which the reference answer may be requested (LearningQuestions R-SUP-3). */
export const TUTOR_REFERENCE_AFTER_ANSWER_ATTEMPTS = 3;
/** Answered clarification requests after which the question may be skipped (LearningQuestions R-SUP-4). */
export const TUTOR_SKIP_AFTER_CLARIFICATIONS = 2;

/** The learner's explicit actions on the asked question besides answering it (LearningQuestions 9.1). */
export const tutorSupportActionSchema = z.enum(["clarify", "hint", "reveal", "skip"]);
export type TutorSupportAction = z.infer<typeof tutorSupportActionSchema>;

/**
 * How the asked question was dealt with in this session (R-SUP-5): still `open`, `answered` on one's own,
 * `assisted` (closed after the reference answer was shown) or `skipped`.
 */
export const tutorQuestionOutcomeSchema = z.enum(["open", "answered", "assisted", "skipped"]);
export type TutorQuestionOutcome = z.infer<typeof tutorQuestionOutcomeSchema>;

/** How the server understood a typed input: an answer, a question about the question, or a request for help. */
export const tutorLearnerInputSchema = z.enum(["answer", "clarification", "help"]);
export type TutorLearnerInput = z.infer<typeof tutorLearnerInputSchema>;

const supportCountSchema = z.number().check(z.int(), z.gte(0), z.lte(1_000));

/** The server-owned learning-support state of the asked question (LearningQuestions R-SUP-6). */
export const tutorSupportStateSchema = z.strictObject({
  session: z.uuid(),
  questionHandle: z.uuid(),
  answerAttempts: supportCountSchema,
  clarifications: supportCountSchema,
  canRevealReference: z.boolean(),
  canSkip: z.boolean(),
  /** Whether a reviewed reference answer fits the question and the current code. */
  referenceAvailable: z.boolean(),
  /** The reference answer was shown for this question. */
  referenceShown: z.boolean(),
  outcome: tutorQuestionOutcomeSchema,
});
export type TutorSupportState = z.infer<typeof tutorSupportStateSchema>;

/** Binds an action to the server's support session and question; a retry repeats the same `actionId`. */
export const tutorSupportBindingFields = {
  supportSession: z.uuid(),
  questionHandle: z.uuid(),
  actionId: z.uuid(),
};


function withDefaultResponseStyle(value: unknown): unknown {
  if (typeof value !== "object" || value === null || "responseStyle" in value) return value;
  return { ...value, responseStyle: "normal" };
}

export const tutorContentFields = {
  feedback: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxFeedbackChars))),
  question: z.string().check(z.trim(), z.minLength(1), z.maxLength(2_000)),
  topic: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(120))),
  difficulty: z.optional(tutorDifficultySchema),
  mermaid: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(12_000))),
  diagram: z.optional(tutorUmlDiagramSchema),
  /** Application-owned delivery status, independent of the browser renderer. */
  graphicStatus: z.optional(z.enum(["provided", "unavailable", "not-useful"])),
  focusProgress: z.optional(tutorFocusProgressSchema),
  aspectChoices: z.optional(boundedArray(tutorAspectChoiceSchema, 16)),
  aspectFocus: z.optional(tutorAspectIdSchema),
  ...tutorLearningMetadataFields,
};

const tutorNormalContentResultSchema = z.strictObject({
  ...tutorContentFields,
  answerRating: z.optional(tutorAnswerRatingSchema),
  responseStyle: z.literal("normal"),
});

const tutorPhilosophicalContentResultSchema = z.strictObject({
  ...tutorContentFields,
  answerRating: z.optional(z.never()),
  responseStyle: z.literal("philosophical"),
});

const tutorContentResultUnionSchema = z.discriminatedUnion("responseStyle", [
  tutorNormalContentResultSchema,
  tutorPhilosophicalContentResultSchema,
]);

export function clampTutorDifficulty(value: number): TutorDifficulty {
  const normalized = Number.isFinite(value) ? Math.round(value) : TUTOR_DEFAULT_DIFFICULTY;
  return Math.min(TUTOR_DIFFICULTY_MAX, Math.max(TUTOR_DIFFICULTY_MIN, normalized));
}

export function calculateNextTutorDifficulty(
  currentDifficulty: TutorDifficulty,
  ratings: readonly TutorAnswerRating[],
): TutorDifficulty {
  const recentRatings = ratings.slice(-TUTOR_ADAPTIVE_RATING_WINDOW);
  if (recentRatings.length === 0) return currentDifficulty;

  const weightedSum = recentRatings.reduce((sum, rating, index) => sum + TUTOR_RATING_DIFFICULTY_DELTAS[rating] * (index + 1), 0);
  const weightSum = recentRatings.reduce((sum, _rating, index) => sum + index + 1, 0);
  const dampedStep = Math.max(TUTOR_ADAPTIVE_MIN_STEP, Math.min(TUTOR_ADAPTIVE_MAX_STEP, Math.round(weightedSum / weightSum)));
  return clampTutorDifficulty(currentDifficulty + dampedStep);
}



/** The most Tutor requests one model check sends; the learner sees it before starting one (ADR 0013). */
export const TUTOR_MODEL_CHECK_MAX_REQUESTS = 11;

const tutorModelCheckResultFields = {
  passed: z.boolean(),
  /** Why the check failed: no usable answers (`technical`) or wrong ratings (`subject`). */
  reason: z.optional(z.enum(["technical", "subject"])),
  checkedAt: z.number().check(z.int(), z.gte(0)),
};
/** The result of the last check of a model, shared by everyone on the instance. */
const tutorModelCheckResultSchema = z.strictObject(tutorModelCheckResultFields);
export type TutorModelCheckResult = z.infer<typeof tutorModelCheckResultSchema>;

/**
 * How the server currently judges one offered model (ADR 0012): its curated role for `Automatic`
 * (`approved`, `fallback` = substitute, `checked` = substitute by a passed check, `other` = manual only) and
 * its learned health.
 */
export const tutorModelStatusSchema = z.strictObject({
  model: tutorModelSchema,
  role: z.enum(["approved", "fallback", "checked", "other"]),
  health: z.enum(["healthy", "cooling-down", "probing"]),
  check: z.optional(tutorModelCheckResultSchema),
  /** Estimated US dollars for 100 typical Tutor requests, where the provider's model list names prices (ADR 0014). */
  usdPer100Requests: z.optional(z.number().check(z.gte(0))),
});
export type TutorModelStatus = z.infer<typeof tutorModelStatusSchema>;

/** The model `Automatic` would ask next, or `null` when it has none; `substitute` marks one that is not approved. */
export const tutorAutomaticPreviewSchema = z.strictObject({
  model: z.nullable(tutorModelSchema),
  substitute: z.boolean(),
});
export type TutorAutomaticPreview = z.infer<typeof tutorAutomaticPreviewSchema>;

/** What a person says about a recommended model; the UI words it (ADR 0014). */
export const TUTOR_MODEL_HINTS = ["fast", "thorough"] as const;
/** The most models the settings recommend for one provider. */
export const MAX_TUTOR_RECOMMENDATIONS = 4;

/** A model the settings recommend, with its evidence: compared, substitute without comparison, or basic check passed. */
const tutorModelRecommendationSchema = z.strictObject({
  model: tutorModelSchema,
  evidence: z.enum(["approved", "fallback", "checked"]),
  name: z.optional(z.string().check(z.minLength(1), z.maxLength(120))),
  hint: z.optional(z.enum(TUTOR_MODEL_HINTS)),
});
export type TutorModelRecommendation = z.infer<typeof tutorModelRecommendationSchema>;

/** The most models one list may name; the longest known list, OpenRouter's, has about 500 (2026-12-23). */
export const MAX_TUTOR_MODELS = 1_024;

export const tutorModelsResponseSchema = z.strictObject({
    models: boundedArray(tutorModelSchema, MAX_TUTOR_MODELS),
    /** Present when the server keeps a model catalog; older servers send only `models`. */
    modelStatus: z.optional(boundedArray(tutorModelStatusSchema, MAX_TUTOR_MODELS)),
    automatic: z.optional(tutorAutomaticPreviewSchema),
    /** At most four models worth choosing by hand, best evidence first; absent when there is none. */
    recommended: z.optional(boundedArray(tutorModelRecommendationSchema, MAX_TUTOR_RECOMMENDATIONS)),
  });

/** One line of the answer of `POST /api/tutor/model-check` (ADR 0013); the last one is a result or an error. */
export const tutorModelCheckEventSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("progress"), done: z.number().check(z.int(), z.gte(0)), total: z.number().check(z.int(), z.gte(0)) }),
  z.strictObject({ type: z.literal("result"), ...tutorModelCheckResultFields }),
  z.strictObject({ type: z.literal("error"), code: z.string(), message: z.string(), retryAfterSeconds: z.optional(z.number()) }),
]);
export type TutorModelCheckEvent = z.infer<typeof tutorModelCheckEventSchema>;

/** The aspects a new learning round can start with (`POST /api/tutor/aspects`); empty fields as in a question. */
export const tutorStartAspectsResponseSchema = z.strictObject({
    aspectChoices: z.optional(boundedArray(tutorAspectChoiceSchema, 16)),
    aspectFocus: z.optional(tutorAspectIdSchema),
    focusProgress: z.optional(tutorFocusProgressSchema),
  });
export type TutorStartAspects = z.infer<typeof tutorStartAspectsResponseSchema>;

export const tutorContentResultSchema = z.pipe(z.transform(withDefaultResponseStyle), tutorContentResultUnionSchema);

export type TutorContentResult = z.infer<typeof tutorContentResultSchema>;

const tutorDialogFields = {
  question: z.string().check(z.trim(), z.minLength(1), z.maxLength(2_000)),
  answer: z.string().check(z.trim(), z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxAnswerChars)),
  feedback: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxFeedbackChars))),
  ...tutorLearningMetadataFields,
};

const tutorNormalDialogTurnSchema = z.strictObject({
  ...tutorDialogFields,
  answerRating: z.optional(tutorAnswerRatingSchema),
  responseStyle: z.literal("normal"),
});

const tutorPhilosophicalDialogTurnSchema = z.strictObject({
  ...tutorDialogFields,
  answerRating: z.optional(z.never()),
  responseStyle: z.literal("philosophical"),
});

export const tutorDialogTurnSchema = z.pipe(
  z.transform(withDefaultResponseStyle),
  z.discriminatedUnion("responseStyle", [tutorNormalDialogTurnSchema, tutorPhilosophicalDialogTurnSchema]),
);

export type TutorDialogTurn = z.infer<typeof tutorDialogTurnSchema>;




const tutorResponseFields = {
  provider: z.string().check(z.minLength(1), z.maxLength(64)),
  model: z.string().check(z.minLength(1), z.maxLength(128)),
  courseContentSession: z.optional(tutorCourseContentSessionSchema),
  /** Present when the request opted into the learning-support cycle. */
  support: z.optional(tutorSupportStateSchema),
  /** How a typed input was understood; only `answer` is rated. */
  learnerInput: z.optional(tutorLearnerInputSchema),
  /**
   * Whether an answer in the support cycle closed its question (`closed`, the response asks the next one) or
   * left it open (`open`, the same question again, possibly bound anew to changed code). The server decides;
   * a new question handle alone does not mean the question was closed (LearningQuestions 10.7).
   */
  questionStatus: z.optional(z.enum(["open", "closed"])),
  /** Set when `Automatic` answered with a substitute model, curated or checked, that is not approved (ADR 0012, E1). */
  modelSubstitute: z.optional(z.literal(true)),
};

const tutorNormalResponseSchema = z.strictObject({
  ...tutorContentFields,
  answerRating: z.optional(tutorAnswerRatingSchema),
  responseStyle: z.literal("normal"),
  ...tutorResponseFields,
});

const tutorPhilosophicalResponseSchema = z.strictObject({
  ...tutorContentFields,
  answerRating: z.optional(z.never()),
  responseStyle: z.literal("philosophical"),
  ...tutorResponseFields,
});

export const tutorResponseSchema = z.pipe(
  z.transform(withDefaultResponseStyle),
  z.discriminatedUnion("responseStyle", [tutorNormalResponseSchema, tutorPhilosophicalResponseSchema]),
);

export type TutorResponse = z.infer<typeof tutorResponseSchema>;
