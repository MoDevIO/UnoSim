import type { Express } from "express";
import { sendApiError } from "../http/send-api-error";

/**
 * Answers every /api path no route handled with 404 and a JSON body.
 * Register it after all API routes and before the static client fallback, which
 * would otherwise answer unknown API paths with index.html and status 200.
 */
export function registerApiNotFound(app: Express): void {
  app.use("/api", (_req, res) => {
    sendApiError(res, 404, "NOT_FOUND", "Unknown API endpoint");
  });
}
