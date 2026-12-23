import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tutorModelsResponseSchema, tutorResponseSchema } from "@shared/tutor";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import { ModelCheckStore } from "../../../server/services/tutor/model-check-store";
import { OtherTutorProviders } from "../../../server/services/tutor/other-tutor-providers";

/** A shared check result reaches `Automatic` of the provider it belongs to (ADR 0013, point 10). */

const MODEL = "learner-checked-model";
const SKETCH = "void setup() {}\nvoid loop() { delay(500); }\n";
let server: http.Server | undefined;

afterEach(async () => {
  vi.unstubAllGlobals();
  server?.closeAllConnections();
  await new Promise<void>((resolve) => server?.close(() => resolve()) ?? resolve());
  server = undefined;
});

/** Real routes and provider clients; every provider address answers the same way without a network. */
async function start() {
  const modelChecks = new ModelCheckStore();
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.unosimIdentity = { subject: "learner.a", roles: ["user"] };
    next();
  });
  registerTutorRoutes(app, {
    modelChecks,
    otherProviders: new OtherTutorProviders([{ id: "mistral", baseUrl: "https://provider.example/v1" }], modelChecks),
    disableRateLimit: true,
    logger: { warn: vi.fn(), error: vi.fn() },
  });
  const url = await new Promise<string>((resolve) => {
    const listening = app.listen(0, "127.0.0.1", () => resolve(`http://127.0.0.1:${(listening.address() as AddressInfo).port}`));
    server = listening;
  });
  const realFetch = fetch;
  vi.stubGlobal("fetch", vi.fn(async (input: string, init?: RequestInit) => {
    if (String(input).startsWith(url)) return realFetch(input, init);
    if (String(input).endsWith("/models")) return Response.json({ data: [{ id: MODEL }] });
    const content = JSON.stringify({ responseStyle: "normal", question: "Was bewirkt delay(500) im Sketch?" });
    return Response.json({ model: MODEL, choices: [{ message: { content } }] });
  }));
  const post = (route: string, body: object) => fetch(`${url}/api/tutor/${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential: "key", ...body }),
  });
  return { post, modelChecks };
}

describe("Automatic with a checked model (ADR 0013)", () => {
  it.each([["kiconnect", "mistral"], ["mistral", "kiconnect"]] as const)("serves %s and leaves %s without a model", async (provider, unchecked) => {
    const { post, modelChecks } = await start();
    const before = await post("question", { provider, code: SKETCH });
    expect(before.status).toBe(503);
    expect(await before.text()).toContain("AUTO_MODEL_UNAVAILABLE");

    await modelChecks.record(provider, MODEL, { passed: true });

    const models = tutorModelsResponseSchema.parse(await (await post("models", { provider })).json());
    expect(models.modelStatus).toEqual([expect.objectContaining({ model: MODEL, role: "checked", check: expect.objectContaining({ passed: true }) })]);
    expect(models.automatic).toEqual({ model: MODEL, substitute: true });
    const answered = await post("question", { provider, code: SKETCH });
    expect(answered.status).toBe(200);
    expect(tutorResponseSchema.parse(await answered.json())).toMatchObject({ provider, model: MODEL, modelSubstitute: true });
    expect((await post("question", { provider: unchecked, code: SKETCH })).status).toBe(503);

    await modelChecks.record(provider, MODEL, { passed: false, reason: "subject" });
    expect((await post("question", { provider, code: SKETCH })).status).toBe(503);
  });
});
