import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tutorModelsResponseSchema, tutorResponseSchema } from "@shared/tutor";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import { CuratedModelSource } from "../../../server/services/tutor/curated-model-source";
import { parseTutorModels } from "../../../server/services/tutor/curated-models";
import { ModelCheckStore } from "../../../server/services/tutor/model-check-store";
import { OtherTutorProviders } from "../../../server/services/tutor/other-tutor-providers";

/** Recommendations, `Automatic` and costs of a second provider over HTTP (ADR 0014); only the provider is simulated. */

const servers: http.Server[] = [];
const check = { date: "2027-01-10", reference: "TUT-07 live comparison" };
const MODELS = [
  { id: "vendor/plain", pricing: { prompt: "0", completion: "0" } },
  { id: "vendor/approved", pricing: { prompt: "0.0000001", completion: "0.0000005" } },
  { id: "vendor/failed" },
  { id: "vendor/checked", pricing: { prompt: "-1", completion: "-1" } },
];

afterEach(async () => {
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => {
    server.closeAllConnections();
    server.close(() => resolve());
  })));
});

async function listen(app: express.Express): Promise<string> {
  const server = app.listen(0, "127.0.0.1");
  servers.push(server);
  await new Promise<void>((resolve) => server.once("listening", resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

async function start(listsPrices: boolean) {
  const asked: string[] = [];
  const providerApp = express();
  providerApp.use(express.json());
  providerApp.get("/v1/models", (_req, res) => void res.json({ data: MODELS }));
  providerApp.post("/v1/chat/completions", (req, res) => {
    asked.push(req.body.model);
    res.json({ model: req.body.model, choices: [{ message: { content: JSON.stringify({ responseStyle: "normal", question: "Was bewirkt delay(500)?" }) } }] });
  });
  const curated = new CuratedModelSource({
    load: async () => parseTutorModels({
      schemaVersion: 2,
      providers: {
        openrouter: [
          { model: "vendor/gone", tier: "approved", check, recommend: { name: "Gone" } },
          { model: "vendor/failed", tier: "fallback", recommend: { name: "Failed" } },
          { model: "vendor/approved", tier: "approved", check, recommend: { name: "Approved", hint: "fast" } },
        ],
      },
    }),
  });
  await curated.refresh();
  const modelChecks = new ModelCheckStore();
  modelChecks.record("openrouter", "vendor/failed", { passed: false, reason: "subject" });
  modelChecks.record("openrouter", "vendor/checked", { passed: true });
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.unosimIdentity = { subject: "learner.a", roles: ["user"] };
    next();
  });
  registerTutorRoutes(app, {
    service: {} as never,
    otherProviders: new OtherTutorProviders(
      [{ id: "openrouter", baseUrl: `${await listen(providerApp)}/v1`, ...(listsPrices ? { listsPrices } : {}) }],
      modelChecks,
      (provider) => curated.viewFor(provider),
    ),
    modelChecks,
    disableRateLimit: true,
    logger: { warn: vi.fn(), error: vi.fn() },
  });
  const url = await listen(app);
  const post = (route: string, body: object) => fetch(`${url}/api/tutor/${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ credential: "key", provider: "openrouter", ...body }),
  });
  return { post, asked };
}

describe("model recommendations of another provider", () => {
  it("names the recommended models with their evidence and the estimated costs", async () => {
    const { post } = await start(true);
    const body = tutorModelsResponseSchema.parse(await (await post("models", {})).json());
    expect(body.recommended).toEqual([
      { model: "vendor/approved", evidence: "approved", name: "Approved", hint: "fast" },
      { model: "vendor/checked", evidence: "checked" },
    ]);
    expect(body.automatic).toEqual({ model: "vendor/approved", substitute: false });
    expect(body.modelStatus?.map(({ model, usdPer100Requests }) => [model, usdPer100Requests])).toEqual([
      ["vendor/plain", 0], ["vendor/approved", 0.08], ["vendor/failed", undefined], ["vendor/checked", undefined],
    ]);
  });

  it("names no costs for a provider whose prices have no known unit", async () => {
    const { post } = await start(false);
    const body = tutorModelsResponseSchema.parse(await (await post("models", {})).json());
    expect(body.modelStatus?.some((status) => "usdPer100Requests" in status)).toBe(false);
  });

  it("lets Automatic answer with the approved model", async () => {
    const { post, asked } = await start(true);
    const response = await post("question", { code: "void setup() {} void loop() { delay(500); }", model: "auto" });
    expect(response.status).toBe(200);
    expect(tutorResponseSchema.parse(await response.json())).toMatchObject({ model: "vendor/approved" });
    expect(new Set(asked)).toEqual(new Set(["vendor/approved"]));
  });
});
