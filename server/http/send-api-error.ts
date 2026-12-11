import { apiError, type ApiErrorCode } from "@shared/api-error";

/** The part of an Express response the helper needs. */
export type ErrorResponse = {
  setHeader(name: string, value: string): unknown;
  status(code: number): { json(body: unknown): unknown };
};

/**
 * Sends the API error envelope `{ error: { code, message, retryAfterSeconds? } }`.
 * With a wait it also sets `Retry-After` to the same number of seconds.
 */
export function sendApiError(
  res: ErrorResponse,
  status: number,
  code: ApiErrorCode,
  message: string,
  retryAfterSeconds?: number,
): void {
  if (retryAfterSeconds !== undefined) res.setHeader("Retry-After", String(retryAfterSeconds));
  res.status(status).json(apiError(code, message, retryAfterSeconds));
}

const CODE_BY_STATUS: Readonly<Record<number, ApiErrorCode>> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  413: "PAYLOAD_TOO_LARGE",
  415: "UNSUPPORTED_MEDIA_TYPE",
  429: "RATE_LIMITED",
  503: "SYSTEM_BUSY",
};

/** The code of an error that carries only an HTTP status, e.g. from the JSON body parser. */
export function apiErrorCodeForStatus(status: number): ApiErrorCode {
  return CODE_BY_STATUS[status] ?? (status < 500 ? "BAD_REQUEST" : "INTERNAL");
}
