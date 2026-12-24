type TutorErrorPlace = "access" | "model" | "other";

const ACCESS_CODES: ReadonlySet<string> = new Set(["CREDENTIAL_REQUIRED", "CREDENTIAL_INVALID", "CREDIT_EXHAUSTED"]);
const MODEL_CODES: ReadonlySet<string> = new Set([
  "MODEL_UNAVAILABLE",
  "AUTO_MODEL_UNAVAILABLE",
  "MODEL_REQUEST_REJECTED",
  "PROVIDER_RATE_LIMITED",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "INVALID_PROVIDER_RESPONSE",
]);

export const isTutorAccessCode = (code: string | null) => code !== null && ACCESS_CODES.has(code);

/**
 * The setting a failure belongs to (LearningQuestions 10.8). Without a model list the key has not worked yet,
 * whatever the reason.
 */
export function tutorErrorPlace(errorCode: string | null, failedRequest: string | null | undefined): TutorErrorPlace {
  if (failedRequest === "models" || isTutorAccessCode(errorCode)) return "access";
  return errorCode !== null && MODEL_CODES.has(errorCode) ? "model" : "other";
}
