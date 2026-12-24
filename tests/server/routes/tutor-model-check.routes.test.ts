import express from "express";
import http from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import { MODEL_CHECK_TASKS } from "../../../server/services/tutor/model-check";
import { ModelCheckStore } from "../../../server/services/tutor/model-check-store";
import { tutorModelsResponseSchema } from "../../../shared/tutor";
import { TutorProviderError } from "../../../server/services/tutor/llm-provider";

const MODEL = "vendor-model";

function checkedService() {
  return {
    getAvailableModels: vi.fn().mockResolvedValue([MODEL]),
    generateQuestion: vi.fn().mockResolvedValue({ model: MODEL, result: { question: "Frage?" } }),
    generateDialogResponse: vi.fn(async (_sketch: string, _history: unknown, question: string, answer: string) => {
      const task = MODEL_CHECK_TASKS.find((entry) => entry.question === question && entry.answer === answer);
      return { model: MODEL, result: { question: "Weiter?", answerRating: task?.correct ? 5 : 1 } };
    }),
  };
}

describe("POST /api/tutor/model-check (ADR 0013)", () => {
  let server: http.Server | undefined;

  afterEach(async () => {
    server?.closeAllConnections();
    await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
    server = undefined;
  });

  async function start(service: object, extra: object = {}): Promise<{ url: string; store: ModelCheckStore }> {
    const store = new ModelCheckStore();
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.locals.unosimIdentity = { subject: "local.test", roles: ["user"] };
      next();
    });
    registerTutorRoutes(app, { service: service as never, disableRateLimit: true, modelChecks: store, logger: { warn: vi.fn(), error: vi.fn() }, ...extra });
    const url = await new Promise<string>((resolve) => {
      const listening = app.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(listening.address() as { port: number }).port}`));
      server = listening;
    });
    return { url, store };
  }

  const post = (url: string, body: unknown, signal?: AbortSignal) => fetch(`${url}/api/tutor/model-check`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal,
  });
  const lines = async (response: Response) => (await response.text()).trim().split("\n").map((line) => JSON.parse(line));

  it("streams the progress and the result and shares the result", async () => {
    const { url, store } = await start(checkedService());
    const response = await post(url, { credential: "secret", model: MODEL });
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/x-ndjson");
    const events = await lines(response);
    expect(events[0]).toEqual({ type: "progress", done: 0, total: 7 });
    expect(events.at(-2)).toEqual({ type: "progress", done: 7, total: 7 });
    expect(events.at(-1)).toEqual({ type: "result", passed: true, checkedAt: expect.any(Number) });
    expect(store.resultOf("kiconnect", MODEL)).toMatchObject({ passed: true });
  });

  it("shows the result to another person on the instance", async () => {
    const status = { model: MODEL, role: "other", health: "healthy" };
    const unchecked = { model: "unchecked-model", role: "other", health: "healthy" };
    const service = {
      ...checkedService(),
      getModelStatus: vi.fn().mockResolvedValue({ models: [status, unchecked], automatic: { model: null, substitute: false } }),
    };
    const { url } = await start(service);
    const checked = (await lines(await post(url, { credential: "first-learner", model: MODEL }))).at(-1);

    const response = await fetch(`${url}/api/tutor/models`, {
      method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential: "second-learner" }),
    });
    const body = await response.json();
    expect(body.modelStatus).toEqual([{ ...status, check: { passed: true, checkedAt: checked.checkedAt } }, unchecked]);
    expect(tutorModelsResponseSchema.safeParse(body).success).toBe(true);
  });

  it("answers a refused key with its status and leaves the stored result alone", async () => {
    const service = checkedService();
    service.getAvailableModels.mockRejectedValue(new TutorProviderError("credential-invalid"));
    const { url, store } = await start(service);
    await store.record("kiconnect", MODEL, { passed: true });
    const response = await post(url, { credential: "wrong", model: MODEL });
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({ error: { code: "CREDENTIAL_INVALID" } });
    expect(store.resultOf("kiconnect", MODEL)).toMatchObject({ passed: true });
  });

  it("ends the stream with an error when a limit is reached half-way", async () => {
    const service = checkedService();
    service.generateDialogResponse.mockRejectedValue(new TutorProviderError("rate-limited", 20));
    const { url, store } = await start(service);
    const events = await lines(await post(url, { credential: "secret", model: MODEL }));
    expect(events.at(-1)).toMatchObject({ type: "error", code: "PROVIDER_RATE_LIMITED", retryAfterSeconds: 20 });
    expect(store.resultOf("kiconnect", MODEL)).toBeUndefined();
  });

  it("stops when the learner closes the request, and allows a new check afterwards", async () => {
    const service = checkedService();
    let checkSignal: AbortSignal | undefined;
    service.generateQuestion.mockImplementationOnce((...args: unknown[]) => new Promise((_resolve, reject) => {
      checkSignal = args[5] as AbortSignal;
      checkSignal.addEventListener("abort", () => reject(checkSignal?.reason));
    }));
    const { url, store } = await start(service);
    const controller = new AbortController();
    const response = await post(url, { credential: "secret", model: MODEL }, controller.signal);
    await vi.waitFor(() => expect(checkSignal).toBeDefined());

    const second = await post(url, { credential: "another", model: MODEL });
    expect(second.status).toBe(409);
    expect(await second.json()).toMatchObject({ error: { code: "MODEL_CHECK_RUNNING" } });

    controller.abort();
    await expect(response.text()).rejects.toThrow();
    await vi.waitFor(() => expect(checkSignal?.aborted).toBe(true));
    expect(service.generateDialogResponse).not.toHaveBeenCalled();
    expect(store.resultOf("kiconnect", MODEL)).toBeUndefined();
    await vi.waitFor(async () => expect((await post(url, { credential: "secret", model: MODEL })).status).toBe(200));
  });

  it("rejects a missing key, an unknown field and too many checks", async () => {
    const modelCheckRateLimiter = { checkLimit: vi.fn().mockReturnValue({ allowed: true }) };
    const { url } = await start(checkedService(), { disableRateLimit: false, modelCheckRateLimiter });
    expect((await post(url, { model: MODEL })).status).toBe(400);
    expect((await post(url, { credential: "secret", model: MODEL, url: "https://example.org" })).status).toBe(400);
    modelCheckRateLimiter.checkLimit.mockReturnValue({ allowed: false, retryAfter: 60 });
    expect((await post(url, { credential: "secret", model: MODEL })).status).toBe(429);
  });
});
