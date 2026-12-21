import express from "express";
import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import { tutorModelsResponseSchema, tutorResponseSchema } from "../../../shared/tutor";

async function start(service: object): Promise<{ url: string; server: http.Server }> {
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.unosimIdentity = { subject: "local.test", roles: ["user"] };
    next();
  });
  registerTutorRoutes(app, { service: service as never, disableRateLimit: true, logger: { warn: vi.fn(), error: vi.fn() } });
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${address.port}`, server });
    });
  });
}

async function post(url: string, route: string, body: unknown): Promise<{ status: number; body: unknown }> {
  const response = await fetch(new URL(route, url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() };
}

describe("Tutor routes: model status and substitute marker (ADR 0012, P4)", () => {
  let server: http.Server | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  });

  it("returns each model's role and health and the Automatic preview with the model list", async () => {
    const service = {
      getAvailableModels: vi.fn().mockResolvedValue(["approved-model", "vendor-small"]),
      getModelStatus: vi.fn().mockResolvedValue({
        models: [
          { model: "approved-model", role: "approved", health: "cooling-down" },
          { model: "vendor-small", role: "fallback", health: "healthy" },
        ],
        automatic: { model: "vendor-small", substitute: true },
      }),
    };
    const listening = await start(service);
    server = listening.server;

    const response = await post(listening.url, "/api/tutor/models", { credential: "request-only-secret" });

    expect(response).toEqual({
      status: 200,
      body: {
        models: ["approved-model", "vendor-small"],
        modelStatus: [
          { model: "approved-model", role: "approved", health: "cooling-down" },
          { model: "vendor-small", role: "fallback", health: "healthy" },
        ],
        automatic: { model: "vendor-small", substitute: true },
      },
    });
    expect(tutorModelsResponseSchema.safeParse(response.body).success).toBe(true);
    expect(service.getModelStatus).toHaveBeenCalledWith("request-only-secret", expect.any(AbortSignal));
  });

  it("marks a question from a substitute model, and only that one", async () => {
    const generated = { model: "vendor-small", followUpSource: "provider", result: { question: "Was bewirkt digitalWrite(13, HIGH)?" } };
    const service = { generateQuestion: vi.fn().mockResolvedValueOnce({ ...generated, modelSubstitute: true }).mockResolvedValueOnce(generated) };
    const listening = await start(service);
    server = listening.server;

    const substitute = await post(listening.url, "/api/tutor/question", { code: "void setup(){} void loop(){}", credential: "secret" });
    const regular = await post(listening.url, "/api/tutor/question", { code: "void setup(){} void loop(){}", credential: "secret" });

    expect(substitute.body).toMatchObject({ model: "vendor-small", modelSubstitute: true });
    expect(tutorResponseSchema.safeParse(substitute.body).success).toBe(true);
    expect(regular.body).not.toHaveProperty("modelSubstitute");
  });

  it("marks a dialog answer from a substitute model", async () => {
    const service = {
      generateDialogResponse: vi.fn().mockResolvedValue({
        model: "vendor-small",
        modelSubstitute: true,
        followUpSource: "provider",
        result: { question: "Was ändert sich?", responseStyle: "normal", answerRating: 3 },
      }),
    };
    const listening = await start(service);
    server = listening.server;

    const dialog = await post(listening.url, "/api/tutor/dialog", {
      code: "void setup(){} void loop(){}", credential: "secret", history: [], question: "Frage?", answer: "Antwort",
    });

    expect(dialog).toMatchObject({ status: 200, body: { modelSubstitute: true } });
    expect(tutorResponseSchema.safeParse(dialog.body).success).toBe(true);
  });
});
