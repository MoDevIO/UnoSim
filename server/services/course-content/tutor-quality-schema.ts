import { z } from "@shared/zod";
import { boundedArray } from "@shared/bounded-array";

const SAFE_ID = /^[a-z][a-z0-9-]{0,63}$/;

const tutorQualityCaseSchema = z.strictObject({
  id: z.string().check(z.regex(SAFE_ID)),
  example: z.string().check(z.regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/)),
  expectedTopics: z._default(boundedArray(z.string().check(z.regex(SAFE_ID)), 64), []),
  forbiddenTopics: z._default(boundedArray(z.string().check(z.regex(SAFE_ID)), 64), []),
}).check(z.superRefine((value, context) => {
  if (value.expectedTopics.length === 0 && value.forbiddenTopics.length === 0) {
    context.addIssue({ code: "custom", message: "A quality case must declare an expected or forbidden Topic" });
  }
  const overlap = value.expectedTopics.find((topicId) => value.forbiddenTopics.includes(topicId));
  if (overlap) {
    context.addIssue({ code: "custom", message: `Topic cannot be expected and forbidden: ${overlap}` });
  }
}));

export const tutorQualityCasesSchema = z.strictObject({
  schemaVersion: z.literal(1),
  cases: boundedArray(tutorQualityCaseSchema, 256, 1),
}).check(z.superRefine((value, context) => {
  if (new Set(value.cases.map(({ id }) => id)).size !== value.cases.length) {
    context.addIssue({ code: "custom", path: ["cases"], message: "Quality case ids must be unique" });
  }
}));
