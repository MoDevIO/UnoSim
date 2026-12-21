import { describe, expect, it } from "vitest";
import {
  automaticModels,
  curatedTemperatureFor,
  parseCuratedModelsFile,
  type CuratedModelEntry,
  type CuratedModels,
} from "../../../../server/services/tutor/curated-models";

const LISTED = [
  "qwen3-8-27b",
  "mistralai-mistral-small-4-119b-2603",
  "openai-gpt-oss-120b",
  "openai-gpt-5.6-sol",
  "openai-gpt-5.6-luna",
  "qwen-qwen3-embedding-8b",
  "e5-mistral-7b-instruct",
  "openai-gpt5.6-terra",
];
const CHECK = { date: "2026-12-20", reference: "TUT-07 run of 2026-12-20" };

function curated(entries: readonly CuratedModelEntry[]): CuratedModels {
  return { origin: "examples", entries };
}

describe("parseCuratedModelsFile (ADR 0012, tutor/models.yaml)", () => {
  it("keeps model, tier and temperature in file order and drops the check", () => {
    expect(parseCuratedModelsFile({
      schemaVersion: 1,
      models: [
        { model: "openai-gpt-5.6-luna", tier: "approved", temperature: 1, check: CHECK },
        { model: "openai-gpt-5.6-*", tier: "fallback" },
        { model: "qwen3-8-27b", tier: "excluded" },
      ],
    })).toEqual([
      { model: "openai-gpt-5.6-luna", tier: "approved", temperature: 1 },
      { model: "openai-gpt-5.6-*", tier: "fallback" },
      { model: "qwen3-8-27b", tier: "excluded" },
    ]);
  });

  it.each([
    ["an unknown schema version", { schemaVersion: 2, models: [] }],
    ["an unknown field", { schemaVersion: 1, models: [{ model: "a", tier: "fallback", note: "x" }] }],
    ["an unknown tier", { schemaVersion: 1, models: [{ model: "a", tier: "preferred" }] }],
    ["an approval without a check", { schemaVersion: 1, models: [{ model: "a", tier: "approved" }] }],
    ["a model listed twice", { schemaVersion: 1, models: [{ model: "a", tier: "fallback" }, { model: "a", tier: "excluded" }] }],
    ["a pattern that starts with *", { schemaVersion: 1, models: [{ model: "*-luna", tier: "fallback" }] }],
    ["a temperature above 2", { schemaVersion: 1, models: [{ model: "a", tier: "fallback", temperature: 3 }] }],
    ["an exact non-chat model", { schemaVersion: 1, models: [{ model: "qwen-qwen3-embedding-8b", tier: "fallback" }] }],
    ["too many entries", { schemaVersion: 1, models: Array.from({ length: 65 }, (_, index) => ({ model: `m${index}`, tier: "fallback" })) }],
  ])("rejects %s", (_label, input) => {
    expect(() => parseCuratedModelsFile(input)).toThrow();
  });
});

describe("automaticModels (E1 fallback tier, E2 patterns)", () => {
  it("lists approved models first, then the fallback tier, each in curated order", () => {
    expect(automaticModels(LISTED, curated([
      { model: "openai-gpt-oss-120b", tier: "fallback" },
      { model: "openai-gpt-5.6-luna", tier: "approved" },
      { model: "not-offered", tier: "approved" },
      { model: "mistralai-mistral-small-4-119b-2603", tier: "approved" },
    ]))).toEqual([
      { model: "openai-gpt-5.6-luna", tier: "approved" },
      { model: "mistralai-mistral-small-4-119b-2603", tier: "approved" },
      { model: "openai-gpt-oss-120b", tier: "fallback" },
    ]);
  });

  it("expands a pattern to the listed models in provider order, without models named before", () => {
    expect(automaticModels(LISTED, curated([
      { model: "openai-gpt-5.6-luna", tier: "approved" },
      { model: "openai-gpt*", tier: "fallback" },
    ]))).toEqual([
      { model: "openai-gpt-5.6-luna", tier: "approved" },
      { model: "openai-gpt-oss-120b", tier: "fallback" },
      { model: "openai-gpt-5.6-sol", tier: "fallback" },
      { model: "openai-gpt5.6-terra", tier: "fallback" },
    ]);
  });

  it("lets an exact entry win over a pattern, also an exclusion", () => {
    expect(automaticModels(LISTED, curated([
      { model: "openai-gpt-5.6-*", tier: "approved" },
      { model: "openai-gpt-5.6-sol", tier: "excluded" },
      { model: "openai-gpt-5.6-luna", tier: "fallback" },
    ]))).toEqual([{ model: "openai-gpt-5.6-luna", tier: "fallback" }]);
    expect(automaticModels(LISTED, curated([
      { model: "openai-gpt-5.6-*", tier: "approved" },
      { model: "openai-gpt-5.6-sol", tier: "excluded" },
    ]))).toEqual([{ model: "openai-gpt-5.6-luna", tier: "approved" }]);
  });

  it("lets the first matching pattern decide", () => {
    expect(automaticModels(LISTED, curated([
      { model: "openai-*", tier: "excluded" },
      { model: "openai-gpt-5.6-*", tier: "approved" },
    ]))).toEqual([]);
  });

  it("never matches a non-chat model with a pattern", () => {
    expect(automaticModels(LISTED, curated([
      { model: "qwen*", tier: "fallback" },
      { model: "e5-*", tier: "fallback" },
    ]))).toEqual([{ model: "qwen3-8-27b", tier: "fallback" }]);
  });

  it("matches * anywhere and only whole IDs", () => {
    const only = (pattern: string) => automaticModels(LISTED, curated([{ model: pattern, tier: "fallback" }])).map(({ model }) => model);
    expect(only("openai-*-luna")).toEqual(["openai-gpt-5.6-luna"]);
    expect(only("openai-gpt-5.6")).toEqual([]);
    expect(only("o*a*u*")).toEqual(["openai-gpt-5.6-luna"]);
    expect(only("openai-gpt-5.6-luna*")).toEqual(["openai-gpt-5.6-luna"]);
  });
});

describe("curatedTemperatureFor", () => {
  it("names the temperature of the deciding entry", () => {
    const data = curated([
      { model: "openai-gpt5.6-terra", tier: "fallback" },
      { model: "openai-*", tier: "fallback", temperature: 1 },
    ]);
    expect(curatedTemperatureFor("openai-gpt-5.6-sol", data)).toBe(1);
    expect(curatedTemperatureFor("openai-gpt5.6-terra", data)).toBeUndefined();
    expect(curatedTemperatureFor("qwen3-8-27b", data)).toBeUndefined();
  });
});
