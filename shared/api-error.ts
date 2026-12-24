import { z } from "./zod";

/**
 * The one error format of the HTTP API: `{ error: { code, message, retryAfterSeconds? } }`.
 * Every route and middleware answers a failed request with this body; a `Retry-After`
 * header carries the same seconds when `retryAfterSeconds` is present.
 */

/** Every code the HTTP API answers with. Messages are for people; clients branch on the code. */
export const API_ERROR_CODES = [
  // General request handling
  "BAD_REQUEST",
  "UNAUTHORIZED",
  "FORBIDDEN",
  "NOT_FOUND",
  "PAYLOAD_TOO_LARGE",
  "UNSUPPORTED_MEDIA_TYPE",
  "UNSUPPORTED_API_VERSION",
  "INTERNAL",
  // Operations (shared with the WebSocket `operation_error` message)
  "RATE_LIMITED",
  "SYSTEM_BUSY",
  "SIMULATION_ALREADY_ACTIVE",
  "SIMULATION_START_FAILED",
  "RUNTIME_UNAVAILABLE",
  // Examples
  "INVALID_SELECTION",
  "INVALID_REF",
  "INVALID_REVISION",
  "INVALID_SNAPSHOT",
  "SOURCE_UNAVAILABLE",
  "EXAMPLE_NOT_FOUND",
  "LOAD_CAPACITY_EXCEEDED",
  // Tutor
  "CREDENTIAL_REQUIRED",
  "CREDENTIAL_INVALID",
  "CREDIT_EXHAUSTED",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_TIMEOUT",
  "PROVIDER_RATE_LIMITED",
  "MODEL_UNAVAILABLE",
  "AUTO_MODEL_UNAVAILABLE",
  "MODEL_CHECK_RUNNING",
  "MODEL_REQUEST_REJECTED",
  "INVALID_PROVIDER_RESPONSE",
  "INVALID_REQUEST",
  "COURSE_CONTENT_STALE",
  "SUPPORT_SESSION_INVALID",
  "SUPPORT_CONFLICT",
  "SUPPORT_LOCKED",
] as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[number];

/** What a client reads from an error body; the code stays open for codes of newer servers. */
export type ParsedApiError = {
  readonly code: string;
  readonly message: string;
  readonly retryAfterSeconds?: number;
};

const retryAfterSecondsSchema = z.number().check(z.int(), z.positive());

/** The envelope as the server sends it. */
export const apiErrorBodySchema = z.object({
  error: z.object({
    code: z.enum(API_ERROR_CODES),
    message: z.string(),
    retryAfterSeconds: z.optional(retryAfterSecondsSchema),
  }),
});

export type ApiErrorBody = z.infer<typeof apiErrorBodySchema>;

/** The envelope as a client accepts it: any non-empty code, the message and the wait optional. */
const receivedApiErrorBodySchema = z.object({
  error: z.object({
    code: z.string().check(z.minLength(1)),
    message: z.optional(z.unknown()),
    retryAfterSeconds: z.optional(z.unknown()),
  }),
});

export function apiError(code: ApiErrorCode, message: string, retryAfterSeconds?: number): ApiErrorBody {
  return {
    error: retryAfterSeconds === undefined ? { code, message } : { code, message, retryAfterSeconds },
  };
}

/**
 * Reads an API error body. Returns undefined for anything that is not the envelope, so callers
 * fall back to their own message. A missing message becomes "", an invalid wait is dropped.
 */
export function parseApiError(body: unknown): ParsedApiError | undefined {
  const parsed = receivedApiErrorBodySchema.safeParse(body);
  if (!parsed.success) return undefined;
  const { code, message, retryAfterSeconds } = parsed.data.error;
  const text = typeof message === "string" ? message : "";
  const wait = retryAfterSecondsSchema.safeParse(retryAfterSeconds);
  return wait.success ? { code, message: text, retryAfterSeconds: wait.data } : { code, message: text };
}
