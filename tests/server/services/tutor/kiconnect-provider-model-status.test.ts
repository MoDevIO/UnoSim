import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import type { CuratedModelEntry } from "../../../../server/services/tutor/curated-models";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { FAILURES_BEFORE_COOL_DOWN, ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { withTutorDiagnostics } from "../../../../server/services/tutor/tutor-diagnostics";

const previous = { autoModels: config.tutor.autoModels, autoModelsPinned: config.tutor.autoModelsPinned };

function stubProvider(offered: readonly string[]) {
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: offered.map((id) => ({ id })) }), { status: 200 });
    const model = JSON.parse(String(init?.body)).model as string;
    return new Response(JSON.stringify({ model, choices: [{ message: { content: "Was bewirkt digitalWrite(13, HIGH)?" } }] }), { status: 200 });
  }));
}

async function curatedSource(entries: readonly CuratedModelEntry[]): Promise<CuratedModelSource> {
  const source = new CuratedModelSource({ load: async () => ({ status: "valid", entries }) });
  await source.refresh();
  return source;
}

function askAutomatic(provider: KiconnectProvider) {
  return withTutorDiagnostics({ traceId: randomUUID(), requestId: randomUUID(), operation: "question", credential: "request-key" }, () =>
    provider.generateLearningQuestion({ model: "auto", systemPrompt: "system", userPrompt: "user" }, "request-key"));
}

describe("KiconnectProvider model status and substitute marker (ADR 0012, P4)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.assign(config.tutor, previous);
  });

  it("names the curated role of each manual model and the model Automatic would ask next", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "approved-model", tier: "approved" },
      { model: "vendor-*", tier: "fallback" },
    ]);
    const provider = new KiconnectProvider(new ModelCatalog(), curated);

    const status = provider.modelStatus(["vendor-small", "approved-model", "other-model", "vendor-embedding-1"], "request-key");

    expect(status.models).toEqual([
      { model: "vendor-small", role: "fallback", health: "healthy" },
      { model: "approved-model", role: "approved", health: "healthy" },
      { model: "other-model", role: "other", health: "healthy" },
    ]);
    expect(status.automatic).toEqual({ model: "approved-model", substitute: false });
  });

  it("shows a paused approved model and previews the substitute that stands in for it", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "approved-model", tier: "approved" },
      { model: "vendor-small", tier: "fallback" },
    ]);
    const catalog = new ModelCatalog();
    const identity = catalog.identityOf("request-key");
    for (let failure = 0; failure < FAILURES_BEFORE_COOL_DOWN; failure += 1) catalog.record("approved-model", "timeout", identity);
    const provider = new KiconnectProvider(catalog, curated);

    const status = provider.modelStatus(["approved-model", "vendor-small"], "request-key");

    expect(status.models).toContainEqual({ model: "approved-model", role: "approved", health: "cooling-down" });
    expect(status.automatic).toEqual({ model: "vendor-small", substitute: true });
  });

  it("previews no model when Automatic has none", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([{ model: "approved-model", tier: "approved" }]);

    const status = new KiconnectProvider(new ModelCatalog(), curated).modelStatus(["other-model"], "request-key");

    expect(status).toEqual({ models: [{ model: "other-model", role: "other", health: "healthy" }], automatic: { model: null, substitute: false } });
  });

  it("marks an answer from a fallback model as a substitute, and only that one", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "approved-model", tier: "approved" },
      { model: "vendor-*", tier: "fallback" },
    ]);
    stubProvider(["vendor-small"]);
    const substitute = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));
    stubProvider(["approved-model", "vendor-small"]);
    const approved = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(substitute).toMatchObject({ model: "vendor-small", substitute: true });
    expect(approved.model).toBe("approved-model");
    expect(approved).not.toHaveProperty("substitute");
  });
});
