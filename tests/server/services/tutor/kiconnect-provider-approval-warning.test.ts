import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../../server/config";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import type { CuratedModelEntry } from "../../../../server/services/tutor/curated-models";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";

const previous = { autoModels: config.tutor.autoModels, autoModelsPinned: config.tutor.autoModelsPinned };

let offered: readonly string[] = [];

function stubModelList(): void {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: offered.map((id) => ({ id })) }), { status: 200 })));
}

async function providerWith(entries: readonly CuratedModelEntry[]) {
  const source = new CuratedModelSource({ load: async () => ({ status: "valid", entries }) });
  await source.refresh();
  const logger = { warn: vi.fn(), info: vi.fn() };
  return { provider: new KiconnectProvider(new ModelCatalog(), source, logger), logger };
}

/** Each key has its own cached list, so a new key makes the provider fetch the list again. */
let keyNumber = 0;
function freshList(provider: KiconnectProvider, models: readonly string[]) {
  offered = models;
  keyNumber += 1;
  return provider.listModels(`key-${keyNumber}`);
}

describe("KiconnectProvider warning when no approved model is offered (ADR 0012, P5)", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    Object.assign(config.tutor, previous);
  });

  const entries: readonly CuratedModelEntry[] = [
    { model: "approved-model", tier: "approved" },
    { model: "vendor-*", tier: "fallback" },
  ];

  it("warns once, names the substitute, and tells once when an approved model is back", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    stubModelList();
    const { provider, logger } = await providerWith(entries);

    await freshList(provider, ["approved-model", "vendor-small"]);
    expect(logger.warn).not.toHaveBeenCalled();
    expect(logger.info).not.toHaveBeenCalled();

    await freshList(provider, ["vendor-small", "other-model"]);
    await freshList(provider, ["vendor-small", "other-model"]);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]?.[0]).toBe(
      "[Tutor] The provider offers none of the approved models; Automatic uses the substitute vendor-small. Check with npm run tutor:probe.",
    );

    await freshList(provider, ["approved-model"]);
    await freshList(provider, ["approved-model"]);
    expect(logger.info).toHaveBeenCalledTimes(1);
    expect(logger.info.mock.calls[0]?.[0]).toBe("[Tutor] The provider offers an approved model for Automatic again");
  });

  it("warns again when the situation changes from a substitute to no model at all", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    stubModelList();
    const { provider, logger } = await providerWith(entries);

    await freshList(provider, ["vendor-small"]);
    await freshList(provider, ["other-model"]);

    expect(logger.warn).toHaveBeenCalledTimes(2);
    expect(logger.warn.mock.calls[1]?.[0]).toBe(
      "[Tutor] The provider offers none of the approved models; Automatic is unavailable, a manual choice still works. Check with npm run tutor:probe.",
    );
  });

  it("does not check a list again that comes from the cache", async () => {
    Object.assign(config.tutor, { autoModelsPinned: false });
    stubModelList();
    const { provider, logger } = await providerWith(entries);

    offered = ["other-model"];
    await provider.listModels("cached-key");
    offered = ["approved-model"];
    await provider.listModels("cached-key");

    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.info).not.toHaveBeenCalled();
  });

  it("stays quiet when the operator turned Automatic off with an empty pin", async () => {
    Object.assign(config.tutor, { autoModelsPinned: true, autoModels: [] });
    stubModelList();
    const { provider, logger } = await providerWith(entries);

    await freshList(provider, ["other-model"]);

    expect(logger.warn).not.toHaveBeenCalled();
  });
});
