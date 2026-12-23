import type { Express, Response } from "express";
import { tutorModelCheckRequestSchema } from "@shared/tutor-requests";
import type { TutorModelCheckEvent } from "@shared/tutor";
import type { Logger } from "@shared/logger";
import { checkModel } from "../services/tutor/model-check";
import type { ModelCheckStore } from "../services/tutor/model-check-store";
import { TutorProviderError } from "../services/tutor/llm-provider";
import {
  bindRequestAbortSignal,
  enforceTutorRateLimit,
  providerErrorResponse,
  requireOfferedProvider,
  requireRequestCredential,
  responseError,
  type ChooseTutorProvider,
  type TutorRateLimiter,
} from "./tutor-route-helpers";

interface ModelCheckRouteDeps {
  readonly chooseProvider: ChooseTutorProvider;
  readonly store: ModelCheckStore;
  readonly logger: Pick<Logger, "error">;
  readonly rateLimiter?: TutorRateLimiter;
  readonly disableRateLimit?: boolean;
}

/**
 * Checks a model with the learner's key and shares the result on this instance (ADR 0013). The answer is a
 * stream of JSON lines: it reports progress, keeps long checks clear of gateway timeouts, and binds the key to
 * the open request, so closing it stops the check.
 */
export function registerTutorModelCheckRoute(app: Express, deps: ModelCheckRouteDeps): void {
  /** One check per model at a time; a second one would only spend another learner's quota on the same answer. */
  const running = new Set<string>();

  app.post("/api/tutor/model-check", async (req, res) => {
    // A check consists of many provider requests; each has the usual time limit, the whole check has none.
    const signal = bindRequestAbortSignal(req, res, null);
    if (!enforceTutorRateLimit(res, deps)) return;
    const parsed = tutorModelCheckRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      responseError(res, 400, "INVALID_REQUEST", "Zugang oder Modell sind ungültig.");
      return;
    }
    const { credential, model } = parsed.data;
    if (!requireRequestCredential(req, res, credential)) return;
    const chosen = requireOfferedProvider(res, deps.chooseProvider, parsed.data.provider);
    if (!chosen) return;
    const check = `${chosen.provider}\n${model}`;
    if (running.has(check)) {
      responseError(res, 409, "MODEL_CHECK_RUNNING", "Dieses Modell wird gerade geprüft. Das Ergebnis erscheint danach für alle.");
      return;
    }
    running.add(check);
    try {
      const verdict = await checkModel({
        service: chosen.service,
        model,
        credential,
        signal,
        onProgress: (progress) => send(res, { type: "progress", ...progress }),
      });
      const { checkedAt } = await deps.store.record(chosen.provider, model, verdict);
      send(res, { type: "result", checkedAt, ...verdict });
    } catch (error) {
      if (signal.aborted) return;
      sendFailure(res, error, deps.logger);
    } finally {
      running.delete(check);
      if (!res.writableEnded) res.end();
    }
  });
}

function sendFailure(res: Response, error: unknown, logger: ModelCheckRouteDeps["logger"]): void {
  const expected = error instanceof TutorProviderError;
  if (!expected) logger.error("Tutor model check failed without exposing provider details");
  const { status, code, message, retryAfter } = providerErrorResponse(expected ? error : new TutorProviderError("provider-unavailable"));
  // Before the first progress line the request can still fail with a status of its own.
  if (!res.headersSent) responseError(res, status, code, message, retryAfter);
  else send(res, { type: "error", code, message, ...(retryAfter === undefined ? {} : { retryAfterSeconds: retryAfter }) });
}

function send(res: Response, event: TutorModelCheckEvent): void {
  if (res.destroyed || res.writableEnded) return;
  if (!res.headersSent) {
    res.status(200).set({
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
      // Asks a reverse proxy such as nginx to pass each line on at once.
      "X-Accel-Buffering": "no",
    });
  }
  res.write(`${JSON.stringify(event)}\n`);
}
