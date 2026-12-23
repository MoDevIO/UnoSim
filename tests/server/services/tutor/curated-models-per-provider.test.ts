import { afterEach, describe, expect, it } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import { parseCuratedModelsFile, parseTutorModels } from "../../../../server/services/tutor/curated-models";

/** `tutor/models.yaml`, schema version 2: entries and recommendations per provider (ADR 0014). */

const check = { date: "2027-01-10", reference: "TUT-07 live comparison" };
const LUNA = { model: "openai-gpt-5.6-luna", tier: "approved", temperature: 1, check };
const RECOMMENDED = { model: "vendor/model-a", tier: "approved", check, recommend: { name: "Model A", hint: "fast" } };
const file = (providers: unknown) => ({ schemaVersion: 2, providers });
const fallback = (model: string, more: object = {}) => ({ model, tier: "fallback", ...more });
const previous = { ...config.tutor };

afterEach(() => {
  Object.assign(config.tutor, { autoModels: previous.autoModels, autoModelsPinned: previous.autoModelsPinned });
});

describe("tutor/models.yaml version 2", () => {
  it("keeps the entries of each provider apart", () => {
    const input = file({ kiconnect: [LUNA], openrouter: [RECOMMENDED] });
    expect(parseCuratedModelsFile(input)).toEqual([{ model: LUNA.model, tier: "approved", temperature: 1 }]);
    expect(parseCuratedModelsFile(input, "openrouter")).toEqual([
      { model: "vendor/model-a", tier: "approved", recommend: { name: "Model A", hint: "fast" } },
    ]);
    expect(parseCuratedModelsFile(input, "mistral")).toEqual([]);
  });

  it("reads version 1 as the list of KI:connect", () => {
    const input = { schemaVersion: 1, models: [LUNA] };
    expect(parseTutorModels(input)).toEqual({ status: "valid", entries: [{ model: LUNA.model, tier: "approved", temperature: 1 }] });
    expect(parseCuratedModelsFile(input, "openrouter")).toEqual([]);
  });

  it("accepts the same model at two providers and four recommendations at each", () => {
    const four = ["a", "b", "c", "d"].map((id) => fallback(id, { recommend: { name: id } }));
    expect(() => parseTutorModels(file({ kiconnect: four, openrouter: four }))).not.toThrow();
  });

  it.each([
    ["an unknown provider", file({ other: [] })],
    ["a model listed twice at one provider", file({ openrouter: [fallback("a"), fallback("a")] })],
    ["more than 64 entries at one provider", file({ openrouter: Array.from({ length: 65 }, (_, index) => fallback(`m-${index}`)) })],
    ["an approval without a check", file({ openrouter: [{ model: "a", tier: "approved" }] })],
    ["a recommended pattern", file({ openrouter: [fallback("a-*", { recommend: { name: "A" } })] })],
    ["a recommended excluded model", file({ openrouter: [{ model: "a", tier: "excluded", recommend: { name: "A" } }] })],
    ["five recommendations", file({ openrouter: ["a", "b", "c", "d", "e"].map((id) => fallback(id, { recommend: { name: id } })) })],
    ["an empty name", file({ openrouter: [fallback("a", { recommend: { name: "" } })] })],
    ["a blank name", file({ openrouter: [fallback("a", { recommend: { name: " " } })] })],
    ["a name with a control character", file({ openrouter: [fallback("a", { recommend: { name: "A\nB" } })] })],
    ["a name of 61 characters", file({ openrouter: [fallback("a", { recommend: { name: "x".repeat(61) } })] })],
    ["an unknown hint", file({ openrouter: [fallback("a", { recommend: { name: "A", hint: "cheap" } })] })],
    ["a cost by hand", file({ openrouter: [fallback("a", { recommend: { name: "A", cost: "low" } })] })],
    ["a recommendation in version 1", { schemaVersion: 1, models: [fallback("a", { recommend: { name: "A" } })] }],
  ])("rejects %s", (_name, input) => {
    expect(() => parseTutorModels(input)).toThrow();
  });
});

describe("CuratedModelSource.viewFor", () => {
  it("gives another provider its own entries only, whatever the operator pin says", async () => {
    Object.assign(config.tutor, { autoModels: ["vendor/pinned"], autoModelsPinned: true });
    const source = new CuratedModelSource({ load: async () => parseTutorModels(file({ kiconnect: [LUNA], openrouter: [{ ...RECOMMENDED, temperature: 1 }] })) });
    const view = source.viewFor("openrouter");
    const listed = [LUNA.model, "vendor/pinned", "vendor/model-a"];
    expect(view.automaticModels(listed)).toEqual([]);

    await source.refresh();

    expect(view.automaticModels(listed)).toEqual([{ model: "vendor/model-a", tier: "approved" }]);
    expect(view.temperatureFor("vendor/model-a")).toBe(1);
    expect(view.temperatureFor(LUNA.model)).toBeUndefined();
    expect(source.viewFor("mistral").automaticModels(listed)).toEqual([]);
    expect(source.automaticModels(listed)).toEqual([{ model: "vendor/pinned", tier: "approved" }]);
  });

  it("keeps the last valid entries when the file turns invalid", async () => {
    const answers = [parseTutorModels(file({ openrouter: [RECOMMENDED] })), { status: "invalid" as const, reason: "unreadable" }];
    const source = new CuratedModelSource({ load: async () => answers.shift()!, logger: { warn: () => undefined } });
    await source.refresh();
    await source.refresh();
    expect(source.viewFor("openrouter").current().entries).toHaveLength(1);
  });
});
