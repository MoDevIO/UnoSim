import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import type { CuratedModelEntry } from "../../../../server/services/tutor/curated-models";

const previous = { autoModelsPinned: config.tutor.autoModelsPinned };

describe("CuratedModelSource warning for a list without approval (ADR 0012, P5)", () => {
  afterEach(() => {
    Object.assign(config.tutor, previous);
  });

  it("warns once while the list approves no model, and again after an approved list was in force", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    let entries: readonly CuratedModelEntry[] = [{ model: "vendor-*", tier: "fallback" }];
    const logger = { warn: vi.fn() };
    const source = new CuratedModelSource({ load: async () => ({ status: "valid", entries }), logger });

    await source.refresh();
    await source.refresh();
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]?.[0]).toBe("[Tutor] tutor/models.yaml approves no model; Automatic uses fallback models only");

    entries = [{ model: "approved-model", tier: "approved" }];
    await source.refresh();
    expect(logger.warn).toHaveBeenCalledTimes(1);

    entries = [{ model: "vendor-*", tier: "fallback" }];
    await source.refresh();
    expect(logger.warn).toHaveBeenCalledTimes(2);
  });
});
