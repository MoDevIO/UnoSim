import { afterEach, describe, expect, it, vi } from "vitest";
import {
  NO_CURATED_MODELS,
  automaticModels,
  withCheckedModels,
  type CuratedModelEntry,
  type CuratedModelOrigin,
  type CuratedModelView,
} from "../../../../server/services/tutor/curated-models";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { MODEL_CHECK_TTL_MS, ModelCheckStore } from "../../../../server/services/tutor/model-check-store";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";

/** `Automatic` with models that passed the learners' check (ADR 0013, point 10). */

function curated(entries: readonly CuratedModelEntry[], origin: CuratedModelOrigin = "examples"): CuratedModelView {
  const current = { origin, entries };
  return { current: () => current, automaticModels: (listed) => automaticModels(listed, current), temperatureFor: () => undefined };
}

const everyModelPassed = () => true;

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("withCheckedModels", () => {
  it("puts checked models after the approved and the fallback ones, in the provider's order", () => {
    const view = withCheckedModels(curated([
      { model: "spare", tier: "fallback" },
      { model: "approved", tier: "approved" },
    ]), (model) => model !== "unchecked");
    expect(view.automaticModels(["z-checked", "unchecked", "spare", "a-checked", "approved"])).toEqual([
      { model: "approved", tier: "approved" },
      { model: "spare", tier: "fallback" },
      { model: "z-checked", tier: "checked" },
      { model: "a-checked", tier: "checked" },
    ]);
  });

  it("keeps an excluded model and a non-chat model out", () => {
    const view = withCheckedModels(curated([
      { model: "exact", tier: "excluded" },
      { model: "vendor-*", tier: "excluded" },
    ]), everyModelPassed);
    expect(view.automaticModels(["exact", "vendor-small", "text-embedding-3", "other"])).toEqual([{ model: "other", tier: "checked" }]);
  });

  it.each([["a pin", [{ model: "pinned", tier: "approved" }] as const], ["an empty pin", []]])("lets %s replace the whole order", (_name, entries) => {
    const view = withCheckedModels(curated(entries, "environment"), everyModelPassed);
    expect(view.automaticModels(["other"])).toEqual([]);
  });

  it("uses a result only for its provider and only while it counts", async () => {
    let now = 1_000;
    const checks = new ModelCheckStore(undefined, undefined, () => now);
    await checks.record("mistral", "good", { passed: true });
    await checks.record("mistral", "bad", { passed: false, reason: "subject" });
    const modelsOf = (provider: string) => withCheckedModels(NO_CURATED_MODELS, (model) => checks.hasPassed(provider, model))
      .automaticModels(["bad", "good"]).map(({ model }) => model);
    expect(modelsOf("mistral")).toEqual(["good"]);
    expect(modelsOf("openai")).toEqual([]);
    now += MODEL_CHECK_TTL_MS;
    expect(modelsOf("mistral")).toEqual([]);
  });
});

describe("KiconnectProvider with checked models", () => {
  function providerWith(entries: readonly CuratedModelEntry[], failing: readonly string[] = []) {
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) return Response.json({ data: [{ id: "checked" }, { id: "approved" }] });
      const { model } = JSON.parse(String(init?.body)) as { model: string };
      if (failing.includes(model)) return new Response("{}", { status: 500 });
      return Response.json({ model, choices: [{ message: { content: "Was bewirkt digitalWrite(13, HIGH)?" } }] });
    }));
    return new KiconnectProvider(new ModelCatalog(), withCheckedModels(curated(entries), (model) => model === "checked"));
  }
  const ask = (provider: KiconnectProvider) => provider.generateLearningQuestion({ model: "auto", systemPrompt: "s", userPrompt: "u" }, "key");

  it("answers with an approved model first", async () => {
    const answer = await ask(providerWith([{ model: "approved", tier: "approved" }]));
    expect(answer.model).toBe("approved");
    expect(answer.substitute).toBeUndefined();
  });

  it("moves on to a checked model and marks its answer as a substitute", async () => {
    const answer = await ask(providerWith([{ model: "approved", tier: "approved" }], ["approved"]));
    expect(answer).toMatchObject({ model: "checked", substitute: true });
  });

  it("names the role and the substitute in the model status", () => {
    const status = providerWith([]).modelStatus(["checked", "approved"], "key");
    expect(status.models.map(({ model, role }) => [model, role])).toEqual([["checked", "checked"], ["approved", "other"]]);
    expect(status.automatic).toEqual({ model: "checked", substitute: true });
  });
});
