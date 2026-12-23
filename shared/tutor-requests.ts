import { z } from "./zod";
import { TUTOR_LANGUAGES } from "./tutor-language";
import { boardIdSchema } from "./boards";
import { INPUT_LIMITS } from "./input-limits";
import { projectFilesRequestFields, rejectEntryHeaderCollision } from "./schema";
import { boundedArray } from "./bounded-array";
import { TUTOR_PROVIDER_IDS } from "./tutor-providers";
import {
  TUTOR_DEFAULT_DIFFICULTY,
  tutorCourseContentContextSchema,
  tutorCourseContentSessionSchema, tutorAspectFocusRequestSchema,
  tutorDialogTurnSchema,
  tutorDifficultySchema,
  tutorModelSchema,
  tutorSupportBindingFields,
} from "./tutor";

/** Request bodies of the Tutor routes; only the server validates them, so the browser does not load them. */

export const tutorQuestionRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    /** Header files and entry file name of the project, as in `POST /api/compile`; `code` is the entry file. */
    ...projectFilesRequestFields,
    /** Board the sketch is written for; the Tutor's context then names it, its data type sizes and its pins. */
    board: z.optional(boardIdSchema),
    credential: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxCredentialChars))),
    /** The provider the key belongs to; without it KI:connect. The server decides which ones it offers. */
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
    /** Opts into the learning-support cycle (LearningQuestions 3.10); the response then carries `support`. */
    learningSupport: z.optional(z.literal(true)),
  }).check(z.superRefine(rejectEntryHeaderCollision));

/** The sketch whose aspects a new learning round can start with; no provider is asked. */
export const tutorStartAspectsRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    ...projectFilesRequestFields,
    board: z.optional(boardIdSchema),
    graphicsProfile: z.optional(z.literal("uml1-classic-v1")),
    courseContent: z.optional(tutorCourseContentContextSchema),
    /** Sent only as false: the learner switched planning by the aspects of the sketch off. */
    aspectPlanning: z.optional(z.literal(false)),
    /** Sent only when the learner chose a Tutor language other than the default German. */
    language: z.optional(z.enum(TUTOR_LANGUAGES)),
  }).check(z.superRefine(rejectEntryHeaderCollision));

export const tutorModelsRequestSchema = z.strictObject({
    credential: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxCredentialChars))),
    /** The provider the key belongs to; without it KI:connect. The server decides which ones it offers. */
    provider: z.optional(z.enum(TUTOR_PROVIDER_IDS)),
  });

/** Asks the server to check one model with the learner's key (ADR 0013). */
export const tutorModelCheckRequestSchema = z.strictObject({
    credential: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxCredentialChars))),
    /** The provider the key belongs to; without it KI:connect. The server decides which ones it offers. */
    provider: z.optional(z.enum(TUTOR_PROVIDER_IDS)),
    model: tutorModelSchema,
  });

export const tutorDialogRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    ...projectFilesRequestFields,
    board: z.optional(boardIdSchema),
    history: boundedArray(tutorDialogTurnSchema, INPUT_LIMITS.tutor.maxHistoryEntries),
    question: z.string().check(z.trim(), z.minLength(1), z.maxLength(2_000)),
    answer: z.string().check(z.trim(), z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxAnswerChars)),
    credential: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.tutor.maxCredentialChars))),
    /** The provider the key belongs to; without it KI:connect. The server decides which ones it offers. */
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
    // Compatibility rule (LearningQuestions 9.1): without these three fields the dialog keeps the MVP behavior.
    supportSession: z.optional(tutorSupportBindingFields.supportSession),
    questionHandle: z.optional(tutorSupportBindingFields.questionHandle),
    actionId: z.optional(tutorSupportBindingFields.actionId),
  }).check(z.superRefine(rejectEntryHeaderCollision), z.superRefine((value, context) => {
    const bound = [value.supportSession, value.questionHandle, value.actionId].filter((field) => field !== undefined).length;
    if (bound !== 0 && bound !== 3) {
      context.addIssue({ code: "custom", path: ["supportSession"], message: "supportSession, questionHandle and actionId belong together" });
    }
  }));
