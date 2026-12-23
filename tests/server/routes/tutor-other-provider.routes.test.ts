import express from "express";
import http from "node:http";
import { randomUUID } from "node:crypto";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { tutorModelsResponseSchema, tutorResponseSchema } from "@shared/tutor";
import { tutorSupportResponseSchema } from "@shared/tutor-support";
import { registerTutorRoutes } from "../../../server/routes/tutor.routes";
import { MODEL_CHECK_TASKS } from "../../../server/services/tutor/model-check";
import { ModelCheckStore } from "../../../server/services/tutor/model-check-store";
import { OtherTutorProviders } from "../../../server/services/tutor/other-tutor-providers";

/**
 * A second provider serves a whole learning round over HTTP (ADR 0013): the real routes, services and provider
 * client; only the provider itself is simulated, as a server on the loopback address.
 */

const MODEL = "second-model";
const KEY = "key-of-the-second-provider";
const SKETCH = "void setup() {\n  Serial.begin(9600);\n}\n\nvoid loop() {\n  Serial.println(1);\n  delay(500);\n}\n";
const servers: http.Server[] = [];

afterEach(async () => {
  vi.unstubAllGlobals();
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

function answerTo(prompt: string): object {
  if (prompt.startsWith("Erzeuge eine einzige Lernfrage")) return { responseStyle: "normal", question: "Was bewirkt delay(500) im Sketch?" };
  if (prompt.startsWith("Führe den sokratischen Lerndialog")) {
    const task = MODEL_CHECK_TASKS.find(({ question, answer }) => prompt.includes(question) && prompt.includes(`\n${answer}\n`));
    return { responseStyle: "normal", feedback: "Rückmeldung.", question: "Was gibt der Sketch aus?", answerRating: task && !task.correct ? 1 : 5 };
  }
  return { responseStyle: "normal", feedback: "Die Frage zielt auf die Wartezeit zwischen zwei Ausgaben.", question: "Was bewirkt delay(500) im Sketch?" };
}

interface SeenRequest {
  readonly path: string;
  readonly authorization: string | undefined;
}

async function startProvider() {
  const seen: SeenRequest[] = [];
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => {
    seen.push({ path: req.path, authorization: req.header("authorization") });
    next();
  });
  app.get("/v1/models", (_req, res) => void res.json({ data: [{ id: MODEL }] }));
  app.post("/v1/chat/completions", (req, res) => {
    const prompt = req.body.messages[1].content as string;
    res.json({ model: MODEL, choices: [{ message: { content: JSON.stringify(answerTo(prompt)) } }] });
  });
  return { baseUrl: `${await listen(app)}/v1`, seen };
}

async function startUnoSim(baseUrl: string) {
  const kiconnect = Object.fromEntries(["getAvailableModels", "getModelStatus", "generateQuestion", "generateDialogResponse"]
    .map((name) => [name, vi.fn().mockRejectedValue(new Error("KI:connect must not be asked"))]));
  const store = new ModelCheckStore();
  const app = express();
  app.use(express.json());
  app.use((_req, res, next) => {
    res.locals.unosimIdentity = { subject: "learner.a", roles: ["user"] };
    next();
  });
  registerTutorRoutes(app, {
    service: kiconnect as never,
    otherProviders: new OtherTutorProviders([{ id: "mistral", baseUrl }]),
    modelChecks: store,
    disableRateLimit: true,
    logger: { warn: vi.fn(), error: vi.fn() },
  });
  const url = await listen(app);
  const post = (route: string, body: object) => fetch(`${url}/api/tutor/${route}`, {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body),
  });
  return { post, store, kiconnect };
}

describe("a second Tutor provider (ADR 0013)", () => {
  it("serves the model list, a question, a dialog, a hint and the model check", async () => {
    const provider = await startProvider();
    const { post, store, kiconnect } = await startUnoSim(provider.baseUrl);
    const chosen = { credential: KEY, provider: "mistral" };

    const models = await post("models", chosen);
    expect(models.status).toBe(200);
    expect(tutorModelsResponseSchema.parse(await models.json()).models).toEqual([MODEL]);

    const asked = await post("question", { ...chosen, model: MODEL, code: SKETCH, learningSupport: true });
    expect(asked.status).toBe(200);
    const question = tutorResponseSchema.parse(await asked.json());
    expect(question).toMatchObject({ provider: "mistral", model: MODEL });

    const bind = (support: typeof question.support) => ({
      supportSession: support!.session, questionHandle: support!.questionHandle, actionId: randomUUID(),
    });
    const hinted = await post("support", {
      ...chosen, model: MODEL, code: SKETCH, history: [], action: "hint", ...bind(question.support),
    });
    expect(hinted.status).toBe(200);
    const hint = tutorSupportResponseSchema.parse(await hinted.json());
    expect(hint).toMatchObject({ provider: "mistral", action: "hint" });

    const answered = await post("dialog", {
      ...chosen, model: MODEL, code: SKETCH, history: [], question: question.question,
      answer: "Der Sketch wartet eine halbe Sekunde.", ...bind(hint.support),
    });
    expect(answered.status).toBe(200);
    expect(tutorResponseSchema.parse(await answered.json())).toMatchObject({ provider: "mistral", model: MODEL, answerRating: 5 });

    const checked = await post("model-check", { ...chosen, model: MODEL });
    expect((await checked.text()).trim().split("\n").at(-1)).toContain('"passed":true');
    expect(store.resultOf("mistral", MODEL)).toMatchObject({ passed: true });
    expect(store.resultOf("kiconnect", MODEL)).toBeUndefined();

    expect(new Set(provider.seen.map(({ authorization }) => authorization))).toEqual(new Set([`Bearer ${KEY}`]));
    for (const method of Object.values(kiconnect)) expect(method).not.toHaveBeenCalled();
  });

  it("has no Automatic, because the curated list belongs to KI:connect", async () => {
    const { post } = await startUnoSim((await startProvider()).baseUrl);
    const response = await post("question", { credential: KEY, provider: "mistral", code: SKETCH });
    expect(response.status).toBe(503);
    expect(await response.text()).toContain("AUTO_MODEL_UNAVAILABLE");
  });

  it.each([["an unknown", "https://attacker.example/v1"], ["an unreleased", "openai"]])(
    "refuses %s provider on every route and sends it nothing", async (_kind, provider) => {
      const simulated = await startProvider();
      const { post, kiconnect } = await startUnoSim(simulated.baseUrl);
      const support = { supportSession: randomUUID(), questionHandle: randomUUID(), actionId: randomUUID() };
      const outbound = vi.fn(fetch);
      vi.stubGlobal("fetch", outbound);
      const bodies = {
        models: {},
        question: { code: SKETCH },
        dialog: { code: SKETCH, history: [], question: "Frage?", answer: "Antwort" },
        support: { code: SKETCH, history: [], action: "hint", ...support },
        "model-check": { model: MODEL },
      };
      for (const [route, body] of Object.entries(bodies)) {
        const response = await post(route, { credential: KEY, provider, ...body });
        expect(response.status, route).toBe(400);
        expect(await response.text(), route).toContain("INVALID_REQUEST");
      }
      expect(outbound).toHaveBeenCalledTimes(Object.keys(bodies).length);
      expect(simulated.seen).toEqual([]);
      for (const method of Object.values(kiconnect)) expect(method).not.toHaveBeenCalled();
    });
});
