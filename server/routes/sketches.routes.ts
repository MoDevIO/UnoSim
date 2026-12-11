import type { Express } from "express";
import { sendApiError } from "../http/send-api-error";
import type { DefaultSketchStore } from "../storage";

/** Read-only: the client only loads the default sketch, so the API exposes no sketch mutations. */
export function registerSketchRoutes(app: Express, sketches: DefaultSketchStore): void {
  app.get("/api/sketches", async (_req, res) => {
    try {
      res.json(await sketches.getAllSketches());
    } catch {
      sendApiError(res, 500, "INTERNAL", "Failed to fetch sketches");
    }
  });

  app.get("/api/sketches/:id", async (req, res) => {
    try {
      const sketch = await sketches.getSketch(req.params.id);
      if (sketch) res.json(sketch);
      else sendApiError(res, 404, "NOT_FOUND", "Sketch not found");
    } catch {
      sendApiError(res, 500, "INTERNAL", "Failed to fetch sketch");
    }
  });
}
