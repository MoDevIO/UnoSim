import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import type { TutorModelsCapability } from "../../../../server/services/tutor/curated-models";

const LISTED = ["mistralai-mistral-small-4-119b-2603", "openai-gpt-5.6-sol", "openai-gpt-5.6-luna", "openai-gpt5.6-terra"];
const previous = { autoModels: config.tutor.autoModels, autoModelsPinned: config.tutor.autoModelsPinned };
const ENTRIES = [
  { model: "mistralai-mistral-small-4-119b-2603", tier: "approved" },
  { model: "openai-gpt-5.6-*", tier: "fallback", temperature: 1 },
] as const;
const FROM_EXAMPLES: TutorModelsCapability = { status: "valid", entries: ENTRIES };

function sourceWith(results: Array<TutorModelsCapability | Error>, now = () => 0) {
  const load = vi.fn(async () => {
    const next = results.length > 1 ? results.shift() : results[0];
    if (next instanceof Error) throw next;
    return next ?? { status: "absent" as const };
  });
  const logger = { warn: vi.fn() };
  return { source: new CuratedModelSource({ load, logger, now, refreshMs: 1000 }), load, logger };
}

afterEach(() => {
  Object.assign(config.tutor, previous);
});

describe("CuratedModelSource (ADR 0012, point 2)", () => {
  it("uses the built-in list until the examples source has answered, then tutor/models.yaml", async () => {
    Object.assign(config.tutor, { autoModels: ["openai-gpt-5.6-luna"], autoModelsPinned: false });
    const { source } = sourceWith([FROM_EXAMPLES]);
    expect(source.current().origin).toBe("built-in");
    expect(source.automaticModels(LISTED)).toEqual([{ model: "openai-gpt-5.6-luna", tier: "approved" }]);
    await source.refresh();
    expect(source.current().origin).toBe("examples");
    expect(source.automaticModels(LISTED)).toEqual([
      { model: "mistralai-mistral-small-4-119b-2603", tier: "approved" },
      { model: "openai-gpt-5.6-sol", tier: "fallback" },
      { model: "openai-gpt-5.6-luna", tier: "fallback" },
    ]);
    expect(source.temperatureFor("openai-gpt-5.6-sol")).toBe(1);
    expect(source.temperatureFor("mistralai-mistral-small-4-119b-2603")).toBeUndefined();
  });

  it("lets the operator pin replace the curated list completely, with exact IDs only", async () => {
    Object.assign(config.tutor, { autoModels: ["openai-gpt5.6-terra", "openai-gpt-5.6-*"], autoModelsPinned: true });
    const { source, load } = sourceWith([FROM_EXAMPLES]);
    await source.refresh();
    expect(source.current().origin).toBe("environment");
    expect(source.automaticModels(LISTED)).toEqual([{ model: "openai-gpt5.6-terra", tier: "approved" }]);
    expect(source.temperatureFor("openai-gpt-5.6-sol")).toBeUndefined();
    source.current();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("keeps the last valid list when the file turns invalid, goes missing or cannot be reached", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    const { source, logger } = sourceWith([
      FROM_EXAMPLES,
      { status: "invalid", reason: "Tutor models file is invalid" },
      { status: "invalid", reason: "Tutor models file is invalid" },
      { status: "absent" },
      new Error("examples source unavailable"),
    ]);
    for (let round = 0; round < 5; round += 1) {
      await source.refresh();
      expect(source.current().entries).toEqual(ENTRIES);
    }
    // The same problem is logged once, not on every refresh.
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]?.[0]).toContain("Tutor models file is invalid");
  });

  it("refreshes in the background at most once per interval and never waits for it", async () => {
    Object.assign(config.tutor, { autoModels: ["openai-gpt-5.6-luna"], autoModelsPinned: false });
    let now = 0;
    let release: (value: TutorModelsCapability) => void = () => undefined;
    const load = vi.fn(() => new Promise<TutorModelsCapability>((resolve) => { release = resolve; }));
    const source = new CuratedModelSource({ load, now: () => now, refreshMs: 1000 });
    source.start();
    expect(source.current().origin).toBe("built-in");
    now = 500;
    source.current();
    expect(load).toHaveBeenCalledTimes(1);
    release(FROM_EXAMPLES);
    await vi.waitFor(() => expect(source.current().origin).toBe("examples"));
    now = 1500;
    source.current();
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("without a loader stays on the configured list", async () => {
    Object.assign(config.tutor, { autoModels: ["openai-gpt-5.6-luna"], autoModelsPinned: false });
    const source = new CuratedModelSource();
    await source.refresh();
    expect(source.current()).toEqual({ origin: "built-in", entries: [{ model: "openai-gpt-5.6-luna", tier: "approved" }] });
  });
});
