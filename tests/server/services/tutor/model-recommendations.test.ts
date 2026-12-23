import { describe, expect, it } from "vitest";
import type { TutorModelStatus } from "@shared/tutor";
import type { CuratedModelEntry } from "../../../../server/services/tutor/curated-models";
import { usdPer100Requests } from "../../../../server/services/tutor/model-price";
import { recommendedModels } from "../../../../server/services/tutor/model-recommendations";

const status = (model: string, role: TutorModelStatus["role"], passed?: boolean): TutorModelStatus => ({
  model, role, health: "healthy",
  ...(passed === undefined ? {} : { check: { passed, checkedAt: 1, ...(passed ? {} : { reason: "subject" as const }) } }),
});
const entry = (model: string, tier: CuratedModelEntry["tier"], name?: string): CuratedModelEntry => ({ model, tier, ...(name ? { recommend: { name } } : {}) });

describe("recommendedModels (ADR 0014)", () => {
  it("puts approved before fallback before checked models and stops at four", () => {
    const statuses = [status("c1", "checked", true), status("c2", "checked", true), status("f", "fallback"), status("a1", "approved"), status("a2", "approved")];
    const entries = [entry("f", "fallback", "F"), entry("a1", "approved", "A1"), entry("a2", "approved", "A2")];
    expect(recommendedModels(statuses, entries)).toEqual([
      { model: "a1", evidence: "approved", name: "A1" },
      { model: "a2", evidence: "approved", name: "A2" },
      { model: "f", evidence: "fallback", name: "F" },
      { model: "c1", evidence: "checked" },
    ]);
  });

  it("leaves out models that are not listed, failed the check or are not recommended by anybody", () => {
    const statuses = [status("failed", "approved", false), status("silent", "approved"), status("other", "other")];
    const entries = [entry("failed", "approved", "Failed"), entry("silent", "approved"), entry("gone", "approved", "Gone")];
    expect(recommendedModels(statuses, entries)).toEqual([]);
  });
});

describe("usdPer100Requests", () => {
  const priced = (pricing: unknown) => usdPer100Requests({ id: "m", pricing });

  it("estimates 100 requests of 3,000 tokens in and 1,000 out", () => {
    expect(priced({ prompt: "0.0000001", completion: "0.0000005" })).toBe(0.08);
    expect(priced({ prompt: "0.000000825", completion: "0.000004125", request: "0.01" })).toBe(1.66);
    expect(priced({ prompt: "0", completion: "0" })).toBe(0);
  });

  it.each([
    ["no prices", undefined],
    ["a price that depends on the model behind a router", { prompt: "-1", completion: "-1" }],
    ["half a price", { prompt: "0.1" }],
    ["text", { prompt: "free", completion: "free" }],
    ["numbers of unknown unit", { prompt: 1, completion: 1 }],
  ])("names no cost for %s", (_name, pricing) => {
    expect(priced(pricing)).toBeUndefined();
  });
});
