import express from "express";
import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import type { LLMProvider } from "../../../server/services/tutor/llm-provider";
import { TUTOR_LANGUAGE_GUIDANCE } from "../../../server/services/tutor/tutor-language";
import { TutorService } from "../../../server/services/tutor/tutor-service";

function listen(app: express.Express): Promise<{ url: string; server: http.Server }> {
  return new Promise((resolve) => {
    const server = app.listen(0, "127.0.0.1", () => {
      const address = server.address() as { port: number };
      resolve({ url: `http://127.0.0.1:${address.port}`, server });
    });
  });
}

async function post(url: string, route: string, body: unknown): Promise<{ status: number; body: Record<string, unknown> }> {
  const response = await fetch(new URL(route, url), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}

describe("Tutor language of a request", () => {
  let server: http.Server | undefined;

  afterEach(async () => {
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
    server = undefined;
  });

  async function start(provider: LLMProvider): Promise<string> {
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.locals.unosimIdentity = { subject: "local.test", roles: ["user"] };
      next();
    });
    registerTutorRoutes(app, { service: new TutorService(provider), disableRateLimit: true, logger: { warn: vi.fn(), error: vi.fn() } });
    const listening = await listen(app);
    server = listening.server;
    return listening.url;
  }

  const answeringProvider = (): LLMProvider => ({
    listModels: vi.fn().mockResolvedValue(["pilot-model"]),
    generateLearningQuestion: vi.fn().mockResolvedValue({
      model: "pilot-model",
      result: { question: "What does setup() do once at the start?" },
    }),
  });
  const systemPromptOf = (provider: LLMProvider): string =>
    vi.mocked(provider.generateLearningQuestion).mock.calls[0]?.[0].systemPrompt ?? "";

  it("asks the model for English learner texts when the learner chose English", async () => {
    const provider = answeringProvider();
    const url = await start(provider);

    const response = await post(url, "/api/tutor/question", { code: "void setup(){} void loop(){}", credential: "secret", language: "en" });

    expect(response.status).toBe(200);
    expect(systemPromptOf(provider)).toContain(TUTOR_LANGUAGE_GUIDANCE.en);
  });

  it("keeps the German prompt without a language and for German", async () => {
    for (const language of [undefined, "de"]) {
      const provider = answeringProvider();
      const url = await start(provider);

      expect((await post(url, "/api/tutor/question", { code: "void setup(){} void loop(){}", credential: "secret", language })).status).toBe(200);
      expect(systemPromptOf(provider)).not.toContain(TUTOR_LANGUAGE_GUIDANCE.en);
      await new Promise<void>((resolve) => server?.close(() => resolve()));
    }
  });

  it("rejects a language the Tutor does not speak", async () => {
    const provider = answeringProvider();
    const url = await start(provider);

    const response = await post(url, "/api/tutor/question", { code: "void setup(){} void loop(){}", credential: "secret", language: "fr" });

    expect(response.status).toBe(400);
    expect(provider.generateLearningQuestion).not.toHaveBeenCalled();
  });

  it("words its own off-topic fallback in the learner's language", async () => {
    const provider = answeringProvider();
    const url = await start(provider);
    const nonsense = { code: "void setup(){}", history: [], question: "What does setup() do?", answer: "???!!!", credential: "secret" };

    const english = await post(url, "/api/tutor/dialog", { ...nonsense, language: "en" });
    const german = await post(url, "/api/tutor/dialog", nonsense);

    expect(english.body).toMatchObject({
      responseStyle: "philosophical",
      feedback: "Thanks for your answer, but it leads away from the sketch. Let's stay with it for a moment.",
      question: "Back to the sketch: What does setup() do?",
    });
    expect(german.body).toMatchObject({ responseStyle: "philosophical", question: "Zurück zum Sketch: What does setup() do?" });
    expect(provider.generateLearningQuestion).not.toHaveBeenCalled();
  });
});
