import { randomUUID } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import type { CuratedModelEntry } from "../../../../server/services/tutor/curated-models";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { getTutorDiagnostics, withTutorDiagnostics } from "../../../../server/services/tutor/tutor-diagnostics";

const previous = { autoModels: config.tutor.autoModels, autoModelsPinned: config.tutor.autoModelsPinned };

/** Lists `offered`, fails the models in `failing` with their status and answers the others. */
function stubProvider(offered: readonly string[], failing: Record<string, number> = {}) {
  const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
    if (url.endsWith("/models")) return new Response(JSON.stringify({ data: offered.map((id) => ({ id })) }), { status: 200 });
    const model = JSON.parse(String(init?.body)).model as string;
    const status = failing[model];
    if (status !== undefined) return new Response("{}", { status });
    return new Response(JSON.stringify({ model, choices: [{ message: { content: "Was bewirkt digitalWrite(13, HIGH)?" } }] }), { status: 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  const requests = () => fetchMock.mock.calls
    .filter(([url]) => !url.endsWith("/models"))
    .map(([, init]) => JSON.parse(String(init?.body)) as { model: string; temperature: number });
  return { requests };
}

async function curatedSource(entries: readonly CuratedModelEntry[]): Promise<CuratedModelSource> {
  const source = new CuratedModelSource({ load: async () => ({ status: "valid", entries }) });
  await source.refresh();
  return source;
}

function askAutomatic(provider: KiconnectProvider) {
  return withTutorDiagnostics({ traceId: randomUUID(), requestId: randomUUID(), operation: "question", credential: "request-key" }, async () => {
    const result = await provider.generateLearningQuestion({ model: "auto", systemPrompt: "system", userPrompt: "user" }, "request-key");
    const reasons = getTutorDiagnostics()?.events.map(({ reason }) => reason).filter(Boolean);
    return { result, reasons };
  });
}

describe("KiconnectProvider with the curated model list (ADR 0012, E1/E2)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.assign(config.tutor, previous);
  });

  it("uses a fallback model only when no approved model is offered, and reports it", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "approved-model", tier: "approved" },
      { model: "vendor-*", tier: "fallback" },
    ]);
    stubProvider(["other-model", "vendor-small", "vendor-embedding-1"]);

    const { result, reasons } = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(result.model).toBe("vendor-small");
    expect(reasons).toContain("model-fallback");
  });

  it("prefers an approved model and reports no fallback", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "vendor-*", tier: "fallback" },
      { model: "approved-model", tier: "approved" },
    ]);
    stubProvider(["vendor-small", "approved-model"]);

    const { result, reasons } = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(result.model).toBe("approved-model");
    expect(reasons).not.toContain("model-fallback");
  });

  it("fails over from an approved model into the fallback tier", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "approved-model", tier: "approved" },
      { model: "vendor-small", tier: "fallback" },
    ]);
    const { requests } = stubProvider(["approved-model", "vendor-small"], { "approved-model": 503 });

    const { result, reasons } = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(requests().map(({ model }) => model)).toEqual(["approved-model", "vendor-small"]);
    expect(result.model).toBe("vendor-small");
    expect(reasons).toEqual(expect.arrayContaining(["model-switched", "model-fallback"]));
  });

  it("never chooses a model that is neither approved nor fallback", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([
      { model: "vendor-*", tier: "fallback" },
      { model: "vendor-small", tier: "excluded" },
    ]);
    stubProvider(["vendor-small", "other-model"]);

    await expect(askAutomatic(new KiconnectProvider(new ModelCatalog(), curated))).rejects.toMatchObject({ kind: "auto-model-unavailable" });
  });

  it("sends the curated temperature until the provider names another one", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const curated = await curatedSource([{ model: "curated-temperature-model", tier: "approved", temperature: 0.7 }]);
    const { requests } = stubProvider(["curated-temperature-model"]);

    await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(requests()).toEqual([expect.objectContaining({ model: "curated-temperature-model", temperature: 0.7 })]);
  });

  it("ignores the curated list while the operator pins UNOSIM_TUTOR_AUTO_MODELS", async () => {
    Object.assign(config.tutor, { autoModels: ["pinned-model"], autoModelsPinned: true });
    const curated = await curatedSource([{ model: "vendor-*", tier: "approved" }]);
    stubProvider(["vendor-small", "pinned-model"]);

    const { result } = await askAutomatic(new KiconnectProvider(new ModelCatalog(), curated));

    expect(result.model).toBe("pinned-model");
  });
});
