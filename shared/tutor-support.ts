import { TUTOR_PROVIDER_IDS } from "./tutor-providers";
import { z } from "./zod";
import { TUTOR_LANGUAGES } from "./tutor-language";
import { boardIdSchema } from "./boards";
import { INPUT_LIMITS } from "./input-limits";
import { projectFilesRequestFields, rejectEntryHeaderCollision } from "./schema";
import { boundedArray } from "./bounded-array";
import {
  TUTOR_DEFAULT_DIFFICULTY,
  tutorContentFields,
  tutorCourseContentContextSchema,
  tutorCourseContentSessionSchema, tutorAspectFocusRequestSchema,
  tutorDialogTurnSchema,
  tutorDifficultySchema,
  tutorFocusProgressSchema,
  tutorModelSchema,
  tutorSupportActionSchema,
  tutorSupportBindingFields,
  tutorSupportStateSchema,
} from "./tutor";

/**
 * Request and response of `POST /api/tutor/support` (LearningQuestions 9.1). Kept apart from `./tutor` so
 * that the browser loads them only when the learner uses a support action.
 */

/** Why no reference answer can be shown. */
export const tutorReferenceUnavailableReasonSchema = z.enum(["no-reference", "not-applicable"]);

export const tutorReferenceViewSchema = z.discriminatedUnion("status", [
  z.strictObject({
    status: z.literal("available"),
    answer: z.string().check(z.trim(), z.minLength(1), z.maxLength(300)),
    explanation: z.string().check(z.trim(), z.minLength(1), z.maxLength(1_500)),
    assumptions: z.optional(boundedArray(z.string().check(z.trim(), z.minLength(1), z.maxLength(160)), 6)),
  }),
  z.strictObject({
    status: z.literal("unavailable"),
    reason: tutorReferenceUnavailableReasonSchema,
  }),
]);
export type TutorReferenceView = z.infer<typeof tutorReferenceViewSchema>;

/** An explicit support action on the asked question; it carries no learner answer (LearningQuestions 9.1). */
export const tutorSupportRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    ...projectFilesRequestFields,
    board: z.optional(boardIdSchema),
    history: boundedArray(tutorDialogTurnSchema, INPUT_LIMITS.tutor.maxHistoryEntries),
    action: tutorSupportActionSchema,
    ...tutorSupportBindingFields,
    credential: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxCredentialChars))),
    /** The provider the key belongs to; without it KI:connect. */
    provider: z.optional(z.enum(TUTOR_PROVIDER_IDS)),
    model: z.optional(tutorModelSchema),
    graphicsProfile: z.optional(z.literal("uml1-classic-v1")),
    difficulty: z._default(tutorDifficultySchema, TUTOR_DEFAULT_DIFFICULTY),
    courseContent: z.optional(tutorCourseContentContextSchema),
    courseContentSession: z.optional(tutorCourseContentSessionSchema),
    aspectFocus: tutorAspectFocusRequestSchema,
    /** Sent only as false: the learner switched planning by the aspects of the sketch off. */
    aspectPlanning: z.optional(z.literal(false)),
    /** Sent only when the learner chose a Tutor language other than the default German. */
    language: z.optional(z.enum(TUTOR_LANGUAGES)),
    /** With `skip` and a chosen `aspectFocus`: the learner changed the aspect, so the question may be left at once. */
    refocus: z.optional(z.literal(true)),
  }).check(z.superRefine(rejectEntryHeaderCollision));
export type TutorSupportRequest = z.infer<typeof tutorSupportRequestSchema>;

/** The next question after a skip; its learning metadata as in a question response. */
const tutorNextQuestionSchema = z.strictObject({
  ...tutorContentFields,
  responseStyle: z.literal("normal"),
});

/**
 * The result of a support action (LearningQuestions 9.1): `explanation` for clarify and hint, `reference` for
 * reveal, and for skip either the `next` question or `completed` with the open areas. None carries a rating.
 */
export const tutorSupportResponseSchema = z.strictObject({
  action: tutorSupportActionSchema,
  explanation: z.optional(z.string().check(z.trim(), z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxFeedbackChars))),
  reference: z.optional(tutorReferenceViewSchema),
  next: z.optional(tutorNextQuestionSchema),
  completed: z.optional(z.literal(true)),
  focusProgress: z.optional(tutorFocusProgressSchema),
  support: z.optional(tutorSupportStateSchema),
  provider: z.string().check(z.minLength(1), z.maxLength(64)),
  model: z.string().check(z.minLength(1), z.maxLength(128)),
  courseContentSession: z.optional(tutorCourseContentSessionSchema),
}).check(z.superRefine((value, context) => {
  const issue = (message: string) => context.addIssue({ code: "custom", message });
  if ((value.action === "clarify" || value.action === "hint") && value.explanation === undefined) issue(`${value.action} needs an explanation`);
  if (value.action === "reveal" && value.reference === undefined) issue("reveal needs a reference view");
  if (value.action !== "reveal" && value.reference !== undefined) issue("only reveal shows a reference");
  if (value.action === "skip" && (value.next === undefined) === (value.completed === undefined)) issue("skip needs either next or completed");
  if (value.action !== "skip" && (value.next !== undefined || value.completed !== undefined)) issue("only skip moves to another question");
  if (value.action !== "skip" && value.support === undefined) issue(`${value.action} needs the support state`);
}));
export type TutorSupportResponse = z.infer<typeof tutorSupportResponseSchema>;
