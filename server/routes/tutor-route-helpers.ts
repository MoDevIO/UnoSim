import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { config } from "../config";
import { TutorProviderError } from "../services/tutor/llm-provider";
import type { TutorService, TutorSource } from "../services/tutor/tutor-service";
import type { TutorProviderId } from "@shared/tutor-providers";
import type { TutorPlanningContentContext } from "../services/tutor/tutor-planning";
import type { BoardId } from "@shared/boards";
import type { RequestIdentity } from "../security/access-control";
import {
  prepareTutorCourseContentSession,
  type TutorCourseContentSessionStore,
  type PinnedTutorCourseContent,
  type ResolvedTutorCourseContent,
  type TutorCourseContentResolver,
} from "../services/course-content/course-content-session";
import { ExamplesError } from "../services/examples/examples-error";
import type { RequestContext } from "../services/examples/source-provider";
import type { TutorCourseContentContext } from "@shared/tutor";
import { setFocus } from "../services/tutor/curriculum/aspect-planner";
import { createAspectSessionState } from "../services/tutor/curriculum/competence-state";
import { sendApiError } from "../http/send-api-error";

/** Shared request handling of the Tutor routes. */

export type TutorRateLimiter = { checkLimit: (identity: string) => { allowed: true } | { allowed: false; retryAfter: number } };

/** The model that answered, with the substitute marker only when `Automatic` used a fallback model (ADR 0012, E1). */
export function answeringModel(generated: { readonly model: string; readonly modelSubstitute?: true }): { readonly model: string; readonly modelSubstitute?: true } {
  return generated.modelSubstitute ? { model: generated.model, modelSubstitute: true } : { model: generated.model };
}

export function responseError(
  res: Response,
  status: number,
  code: "CREDENTIAL_REQUIRED" | "CREDENTIAL_INVALID" | "CREDIT_EXHAUSTED" | "PROVIDER_UNAVAILABLE" | "PROVIDER_TIMEOUT" | "PROVIDER_RATE_LIMITED" | "RATE_LIMITED" | "MODEL_UNAVAILABLE" | "AUTO_MODEL_UNAVAILABLE" | "MODEL_REQUEST_REJECTED" | "INVALID_PROVIDER_RESPONSE" | "INVALID_REQUEST" | "COURSE_CONTENT_STALE"
    | "MODEL_CHECK_RUNNING" | "SUPPORT_SESSION_INVALID" | "SUPPORT_CONFLICT" | "SUPPORT_LOCKED",
  message: string,
  retryAfterSeconds?: number,
): void {
  sendApiError(res, status, code, message, retryAfterSeconds);
}

/** The provider that answers a request, and its service. */
export interface ChosenTutorProvider {
  readonly provider: TutorProviderId;
  readonly service: TutorService;
}
export type ChooseTutorProvider = (id: TutorProviderId | undefined) => ChosenTutorProvider | undefined;

/** The provider the request names; one this server does not offer gets nothing, least of all the key (ADR 0013). */
export function requireOfferedProvider(res: Response, choose: ChooseTutorProvider, id: TutorProviderId | undefined): ChosenTutorProvider | undefined {
  const chosen = choose(id);
  if (!chosen) responseError(res, 400, "INVALID_REQUEST", "Dieser Tutor-Anbieter wird hier nicht angeboten.");
  return chosen;
}

type TutorErrorCode = Parameters<typeof responseError>[2];

interface ProviderErrorResponse {
  readonly status: number;
  readonly code: TutorErrorCode;
  readonly message: string;
  readonly retryAfter?: number;
}

/** What the learner is told about a provider error; it never contains provider text. */
export function providerErrorResponse(error: TutorProviderError): ProviderErrorResponse {
  switch (error.kind) {
    case "credential-invalid":
      return { status: 401, code: "CREDENTIAL_INVALID", message: "Der Tutor-Zugang wurde abgelehnt." };
    case "credit-exhausted":
      return { status: 402, code: "CREDIT_EXHAUSTED", message: "Das Konto zu diesem Tutor-Key hat kein Guthaben." };
    case "provider-timeout":
      return { status: 504, code: "PROVIDER_TIMEOUT", message: "Der Tutor-Dienst hat zu lange nicht geantwortet." };
    case "rate-limited":
      return { status: 429, code: "PROVIDER_RATE_LIMITED", message: "Der Tutor-Anbieter nimmt gerade keine weiteren Anfragen an.", retryAfter: error.retryAfter };
    case "model-unavailable":
      return { status: 502, code: "MODEL_UNAVAILABLE", message: "Das konfigurierte Tutor-Modell ist nicht verfügbar." };
    case "auto-model-unavailable":
      return { status: 503, code: "AUTO_MODEL_UNAVAILABLE", message: "Für „Automatisch“ ist derzeit kein freigegebenes Tutor-Modell verfügbar. Wähle ein Modell manuell aus." };
    case "model-rejected-request":
      return { status: 502, code: "MODEL_REQUEST_REJECTED", message: "Das gewählte Tutor-Modell hat die Anfrage abgelehnt. Wähle ein anderes Modell." };
    case "invalid-response":
      return { status: 502, code: "INVALID_PROVIDER_RESPONSE", message: "Der Tutor-Dienst hat keine gültige Lernfrage geliefert." };
    default:
      return { status: 502, code: "PROVIDER_UNAVAILABLE", message: "Der Tutor-Dienst ist momentan nicht erreichbar." };
  }
}

export function mapProviderError(res: Response, error: TutorProviderError): void {
  const { status, code, message, retryAfter } = providerErrorResponse(error);
  responseError(res, status, code, message, retryAfter);
}

/** Answers a failed request: provider errors by their kind, anything else logged without details and with `message`. */
export function answerRequestFailure(res: Response, error: unknown, logUnexpected: () => void, message: string): void {
  if (error instanceof TutorProviderError) {
    mapProviderError(res, error);
    return;
  }
  logUnexpected();
  responseError(res, 500, "PROVIDER_UNAVAILABLE", message);
}

export function enforceTutorRateLimit(res: Response, deps: { readonly rateLimiter?: TutorRateLimiter; readonly disableRateLimit?: boolean }): boolean {
  if (!deps.rateLimiter || deps.disableRateLimit) return true;
  const identity = res.locals.unosimIdentity as RequestIdentity | undefined;
  if (!identity) {
    responseError(res, 500, "PROVIDER_UNAVAILABLE", "Tutor-Anfrage konnte nicht autorisiert werden.");
    return false;
  }
  const result = deps.rateLimiter.checkLimit(identity.subject);
  if (!result.allowed) {
    responseError(res, 429, "RATE_LIMITED", "Zu viele Tutor-Anfragen. Bitte später erneut versuchen.", result.retryAfter);
    return false;
  }
  return true;
}

export function isLoopbackRequest(req: Request): boolean {
  const address = req.ip || req.socket.remoteAddress || "";
  const normalizedAddress = address.startsWith("::ffff:") ? address.slice("::ffff:".length) : address;
  return normalizedAddress === "127.0.0.1" || normalizedAddress === "::1";
}

export function hasSafeCredentialTransport(req: Request): boolean {
  return req.secure || isLoopbackRequest(req) || config.dockerTestBypassGateway;
}

export function requireRequestCredential(req: Request, res: Response, credential: string | undefined): credential is string {
  if (!credential?.trim()) {
    responseError(res, 400, "CREDENTIAL_REQUIRED", "Für den Pilotbetrieb wird ein persönlicher Tutor-Key benötigt.");
    return false;
  }
  if (!hasSafeCredentialTransport(req)) {
    responseError(res, 400, "INVALID_REQUEST", "Persönliche Tutor-Keys werden außerhalb von Loopback nur über HTTPS übertragen.");
    return false;
  }
  return true;
}

/** Aborts with the request or after `deadlineMs`; `null` sets no deadline for the request as a whole. */
export function bindRequestAbortSignal(req: Request, res: Response, deadlineMs: number | null = config.tutor.timeoutMs): AbortSignal {
  const controller = new AbortController();
  const abort = () => controller.abort(new DOMException("Request aborted", "AbortError"));
  const cleanup = () => {
    clearTimeout(deadline);
    req.off("aborted", abort);
    res.off("close", onClose);
    res.off("finish", cleanup);
  };
  const onClose = () => {
    if (!res.writableEnded) abort();
    cleanup();
  };
  // One deadline for the whole request, not one per provider round trip: when it passes, the learner
  // gets the timeout answer and the running provider calls are cancelled.
  const deadline = deadlineMs === null ? undefined : setTimeout(() => {
    if (!res.headersSent && !res.writableEnded) mapProviderError(res, new TutorProviderError("provider-timeout"));
    controller.abort(new DOMException("Tutor request deadline", "TimeoutError"));
  }, deadlineMs);
  req.once("aborted", abort);
  res.once("close", onClose);
  res.once("finish", cleanup);
  if ((req.destroyed && !req.complete) || res.destroyed) abort();
  return controller.signal;
}

/**
 * The service's last argument: the board id of a lone sketch as before, the whole source when the
 * request carries project files (the entry file is `code`), nothing without either.
 */
export function tutorSource({ board, headers, entryFile }: TutorSource): [] | [BoardId | TutorSource] {
  if (headers?.length || entryFile) return [{ ...(board ? { board } : {}), ...(headers?.length ? { headers } : {}), ...(entryFile ? { entryFile } : {}) }];
  return board ? [board] : [];
}

export type TutorRequestContent = {
  readonly identity: string;
  readonly content: PinnedTutorCourseContent;
  /** Present for an existing session; absent while a new session is only request-scoped. */
  readonly session?: string;
};

/**
 * A new Course Content session becomes visible only here, after the Tutor request
 * succeeded and before its response is sent. Failed, rejected, or aborted requests
 * therefore never leave a session behind.
 */
export function commitTutorSession(content: TutorRequestContent | undefined, sessions: TutorCourseContentSessionStore): string | undefined {
  if (!content) return undefined;
  return content.session ?? sessions.commit(content.identity, content.content);
}

/**
 * Returns undefined for the free Tutor, or after an error response was sent;
 * callers tell both apart by `res.headersSent`.
 */
/**
 * Keeps the aspect the learner chose to deepen in the session: an id, `null` to clear it, absent to leave
 * it. It takes effect with the next question that is planned. A fresh session, as the first question of a
 * round starts one, gets its aspect state here, so a choice made on the start screen is kept.
 */
export function rememberAspectFocus(content: TutorRequestContent | undefined, aspectFocus: string | null | undefined): void {
  if (aspectFocus === undefined || !content) return;
  const state = content.content.progressionState;
  if (aspectFocus === null) {
    if (state.aspects) setFocus(state.aspects, null);
    return;
  }
  state.aspects ??= createAspectSessionState();
  setFocus(state.aspects, aspectFocus);
}

/**
 * The course content as the planner gets it for this request: marked when the learner switched planning by
 * aspects off. The session keeps the unmarked content, so the next request decides anew.
 */
export function planningContent(content: TutorRequestContent | undefined, aspectPlanning: false | undefined): TutorPlanningContentContext | undefined {
  if (!content || aspectPlanning === undefined) return content?.content;
  return { ...content.content, aspectPlanning };
}

export async function resolveTutorContent(
  req: Request,
  res: Response,
  request: TutorCourseContentContext | undefined,
  sessionHandle: string | undefined,
  resolver: TutorCourseContentResolver | undefined,
  sessions: TutorCourseContentSessionStore,
  signal: AbortSignal,
): Promise<TutorRequestContent | undefined> {
  if (signal.aborted) return undefined;
  if (sessionHandle === undefined && request === undefined) return undefined;
  // Sessions are owned by the authenticated subject; without one there is no owner to bind them to.
  const identity = (res.locals.unosimIdentity as RequestIdentity | undefined)?.subject;
  if (!identity) {
    responseError(res, 500, "PROVIDER_UNAVAILABLE", "Tutor-Anfrage konnte nicht autorisiert werden.");
    return undefined;
  }
  if (sessionHandle !== undefined) {
    const pinned = sessions.get(identity, sessionHandle);
    if (!pinned) {
      responseError(res, 400, "INVALID_REQUEST", "Der Tutor-Kontext ist abgelaufen oder ungültig.");
      return undefined;
    }
    return { identity, content: pinned, session: sessionHandle };
  }
  if (request === undefined) return undefined;
  if (!resolver) {
    responseError(res, 400, "INVALID_REQUEST", "Der Course-Content-Kontext ist nicht verfügbar.");
    return undefined;
  }
  const context: RequestContext = {
    identity,
    requestId: req.header("x-request-id") ?? randomUUID(),
    signal,
  };
  let resolved: ResolvedTutorCourseContent;
  try {
    resolved = await resolver.resolveTutorContent(request, context);
  } catch (error) {
    if (!signal.aborted) respondToUnresolvedContent(res, error);
    return undefined;
  }
  if (signal.aborted) return undefined;
  return { identity, content: prepareTutorCourseContentSession(resolved) };
}

/** Sends the error response for unresolved Course Content; the free Tutor needs none. */
export function respondToUnresolvedContent(res: Response, error: unknown): void {
  // Course Content SSOT 11, case G: without the current revision the free Tutor answers.
  if (isSnapshotUnavailable(error)) return;
  if (isStaleCourseContent(error)) {
    // The example's revision is neither a validated snapshot of its selection nor the current one.
    responseError(res, 409, "COURSE_CONTENT_STALE", "Der Kursinhalt wurde aktualisiert. Bitte das Beispiel neu laden.");
    return;
  }
  responseError(res, 400, "INVALID_REQUEST", "Der Course-Content-Kontext ist ungültig oder nicht mehr aktiv.");
}

export function isSnapshotUnavailable(error: unknown): boolean {
  return error instanceof ExamplesError
    && (error.code === "SOURCE_UNAVAILABLE" || error.code === "RATE_LIMITED" || error.code === "LOAD_CAPACITY_EXCEEDED");
}

export function isStaleCourseContent(error: unknown): boolean {
  return error instanceof ExamplesError && (error.code === "INVALID_REVISION" || error.code === "EXAMPLE_NOT_FOUND");
}
