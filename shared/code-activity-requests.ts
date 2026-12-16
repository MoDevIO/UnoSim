import { z } from "./zod";
import { TUTOR_LANGUAGES } from "./tutor-language";
import { boardIdSchema } from "./boards";
import { INPUT_LIMITS } from "./input-limits";
import { projectFilesRequestFields, rejectEntryHeaderCollision } from "./schema";
import { codeActivityTargetSchema } from "./code-activity";

/** Request body of `POST /api/uml/activity`; only the server validates it, so the browser does not load it. */
export const codeActivityRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    ...projectFilesRequestFields,
    board: z.optional(boardIdSchema),
    /** What to draw; the whole sketch when missing. */
    target: z.optional(codeActivityTargetSchema),
    /** Tutor language of the browser; labels in the diagram. Sent only when not German. */
    language: z.optional(z.enum(TUTOR_LANGUAGES)),
  }).check(z.superRefine(rejectEntryHeaderCollision));
