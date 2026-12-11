import { sendApiError, type ErrorResponse } from "../http/send-api-error";

/** Canonical versions for the server-facing HTTP and WebSocket contracts. */
/** 1.1.0 adds `board` and `artifact` to `POST /api/compile` (additive; plan decision E14). */
export const REST_API_VERSION = "1.1.0";
export const WEBSOCKET_PROTOCOL_VERSION = "1.0.0";

/** The current version first; 1.0.0 stays accepted, because 1.1.0 only adds fields. */
export const SUPPORTED_REST_API_VERSIONS = [REST_API_VERSION, "1.0.0"] as const;

/** Accept exact versions and major/minor-compatible shorthand (e.g. `1` or `1.0`). */
export function isSupportedRestApiVersion(requested: string): boolean {
  return SUPPORTED_REST_API_VERSIONS.some((supported) =>
    supported === requested || supported.startsWith(`${requested}.`),
  );
}

export function apiVersionMiddleware(req: { header(name: string): string | undefined }, res: ErrorResponse, next: () => void): void {
  res.setHeader("X-UnoSim-API-Version", REST_API_VERSION);
  const requestedVersion = req.header("accept-version");
  if (requestedVersion && !isSupportedRestApiVersion(requestedVersion)) {
    sendApiError(
      res,
      406,
      "UNSUPPORTED_API_VERSION",
      `Unsupported API version ${requestedVersion}; supported versions: ${SUPPORTED_REST_API_VERSIONS.join(", ")}`,
    );
    return;
  }
  next();
}
