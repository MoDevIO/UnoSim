import type { Express, Request, Response } from "express";
import type { Logger } from "@shared/logger";
import { codeActivityRequestSchema } from "@shared/code-activity-requests";
import type { CodeActivityProblem, CodeActivityResponse, CodeActivityTarget } from "@shared/code-activity";
import type { RequestIdentity } from "../security/access-control";
import { sendApiError } from "../http/send-api-error";
import { getCodeActivityRateLimiter, type RateLimitResult } from "../services/rate-limiter";
import { buildCodeActivity, type CodeActivityBuild } from "../services/tutor/uml/code-activity";
import { exportTutorUml } from "../services/tutor/uml/export";
import { UmlRenderError } from "../services/tutor/uml/limits";
import { tutorUmlRenderer } from "../services/tutor/uml/service";
import type { TutorUmlRenderer } from "../services/tutor/uml/renderer";

type UmlRouteDeps = {
  /** The shared renderer of the Tutor by default (one limit for Java processes per server). */
  readonly renderer?: Pick<TutorUmlRenderer, "available" | "render">;
  readonly rateLimiter?: { checkLimit: (identity: string) => RateLimitResult };
  readonly disableRateLimit?: boolean;
  readonly logger?: Pick<Logger, "warn" | "error">;
};

const BUSY_RETRY_SECONDS = 5;
const SKETCH: CodeActivityTarget = { kind: "sketch" };

/**
 * Aborts when the client leaves. There is no deadline of its own: a job may wait in the render queue, and
 * the renderer ends every render after its own timeout (answered as busy).
 */
function clientAbortSignal(req: Request, res: Response): AbortSignal {
  const controller = new AbortController();
  const abort = () => controller.abort(new DOMException("Request aborted", "AbortError"));
  req.once("aborted", abort);
  res.once("close", () => {
    if (!res.writableEnded) abort();
  });
  return controller.signal;
}

function enforceRateLimit(res: Response, deps: UmlRouteDeps): boolean {
  if (deps.disableRateLimit) return true;
  const identity = res.locals.unosimIdentity as RequestIdentity | undefined;
  if (!identity) {
    deps.logger?.error("[UML Route] Missing trusted request identity");
    sendApiError(res, 500, "INTERNAL", "The diagram could not be drawn.");
    return false;
  }
  const limit = (deps.rateLimiter ?? getCodeActivityRateLimiter()).checkLimit(identity.subject);
  if (!limit.allowed) {
    sendApiError(res, 429, "RATE_LIMITED", "Too many diagram requests. Please try again later.", limit.retryAfter);
    return false;
  }
  return true;
}

function sendUnsupported(res: Response, target: CodeActivityTarget, targets: CodeActivityBuild["targets"], problem: CodeActivityProblem): void {
  const body: CodeActivityResponse = { status: "unsupported", target, targets, problem };
  res.status(200).json(body);
}

/** Answers a renderer failure; nothing but the kind is logged, never the code. */
function respondRenderError(res: Response, error: unknown, target: CodeActivityTarget, targets: CodeActivityBuild["targets"], deps: UmlRouteDeps): void {
  const kind = error instanceof UmlRenderError ? error.kind : "unexpected";
  if (kind === "render-output-invalid") return sendUnsupported(res, target, targets, { reason: "too-large" });
  if (kind === "renderer-unavailable") return sendApiError(res, 503, "RUNTIME_UNAVAILABLE", "The diagram renderer is not installed on this server.");
  if (kind === "render-queue-limit" || kind === "renderer-timeout")
    return sendApiError(res, 503, "SYSTEM_BUSY", "The diagram service is busy. Please try again in a moment.", BUSY_RETRY_SECONDS);
  deps.logger?.error(`[UML Route] Activity diagram failed: ${kind}`);
  sendApiError(res, 500, "INTERNAL", "The diagram could not be drawn.");
}

export function registerUmlRoutes(app: Express, deps: UmlRouteDeps = {}): void {
  const renderer = deps.renderer ?? tutorUmlRenderer;
  app.post("/api/uml/activity", async (req, res) => {
    if (!enforceRateLimit(res, deps)) return;
    const parsed = codeActivityRequestSchema.safeParse(req.body);
    if (!parsed.success) return sendApiError(res, 400, "INVALID_REQUEST", "Invalid sketch or diagram target.");
    const { code, headers, entryFile, board, language } = parsed.data;
    const target = parsed.data.target ?? SKETCH;
    const build = buildCodeActivity({ code, headers, entryFile, board, language }, target);
    if (!build.ok) return sendUnsupported(res, target, build.targets, build.problem);
    const signal = clientAbortSignal(req, res);
    try {
      if (!(await renderer.available())) return sendApiError(res, 503, "RUNTIME_UNAVAILABLE", "The diagram renderer is not installed on this server.");
      const image = await renderer.render(exportTutorUml(build.proposal, build.exportOptions), "activity", signal);
      if (signal.aborted) return;
      const { svg, width, height, bytes, rendererRevision } = image;
      const body: CodeActivityResponse = { status: "diagram", target, targets: build.targets, image: { svg, width, height, bytes, rendererRevision } };
      res.status(200).json(body);
    } catch (error) {
      if (signal.aborted || res.headersSent) return;
      respondRenderError(res, error, target, build.targets, deps);
    }
  });
}
