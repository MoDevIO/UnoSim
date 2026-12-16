import { z } from "./zod";
import { boundedArray } from "./bounded-array";
import { tutorUmlImageSchema } from "./tutor-uml";

/** What the editor's activity diagram shows: the whole sketch (setup and loop) or one function of the project. */
export const codeActivityTargetSchema = z.union([
  z.strictObject({ kind: z.literal("sketch") }),
  z.strictObject({
    kind: z.literal("function"),
    file: z.string().check(z.minLength(1), z.maxLength(180)),
    line: z.number().check(z.int(), z.positive()),
    /** Tells apart functions that start on the same line. */
    name: z.string().check(z.regex(/^[A-Za-z_]\w*$/), z.maxLength(100)),
  }),
]);
export type CodeActivityTarget = z.infer<typeof codeActivityTargetSchema>;

const CODE_ACTIVITY_REASONS = [
  "syntax", "preprocessor", "missing-callbacks", "runtime-override", "callback-reference",
  "unsupported-board", "unsupported-statement", "nested-return", "too-large", "target-missing",
] as const;

/**
 * Why one statement cannot be drawn. For `unsupported-statement`: statement, return-not-last, too-long,
 * empty-loop, empty-statement, unreachable. For `nested-return`: in-callback (setup/loop), in-loop (body of a while/for).
 */
const CODE_ACTIVITY_DETAILS = [
  "statement", "return-not-last", "too-long", "empty-loop", "empty-statement", "unreachable", "in-callback", "in-loop",
] as const;

export const codeActivityProblemSchema = z.strictObject({
  reason: z.enum(CODE_ACTIVITY_REASONS),
  detail: z.optional(z.enum(CODE_ACTIVITY_DETAILS)),
  /** Short keyword of the statement, e.g. "switch", "do-while", "break". */
  statement: z.optional(z.string().check(z.maxLength(40))),
  /** Name of a function that changes the Arduino runtime, e.g. "main". */
  name: z.optional(z.string().check(z.maxLength(100))),
  file: z.optional(z.string().check(z.maxLength(180))),
  line: z.optional(z.number().check(z.int(), z.positive())),
});
export type CodeActivityProblem = z.infer<typeof codeActivityProblemSchema>;

export const codeActivityTargetInfoSchema = z.strictObject({
  target: codeActivityTargetSchema,
  label: z.string().check(z.minLength(1), z.maxLength(200)),
});
export type CodeActivityTargetInfo = z.infer<typeof codeActivityTargetInfoSchema>;

/** At most this many targets are listed. */
export const CODE_ACTIVITY_MAX_TARGETS = 64;
const targets = boundedArray(codeActivityTargetInfoSchema, CODE_ACTIVITY_MAX_TARGETS);

export const codeActivityResponseSchema = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("diagram"), target: codeActivityTargetSchema, targets, image: tutorUmlImageSchema }),
  z.strictObject({ status: z.literal("unsupported"), target: codeActivityTargetSchema, targets, problem: codeActivityProblemSchema }),
]);
export type CodeActivityResponse = z.infer<typeof codeActivityResponseSchema>;
