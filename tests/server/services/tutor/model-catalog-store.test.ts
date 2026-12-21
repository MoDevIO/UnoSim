import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { ModelCatalogStore } from "../../../../server/services/tutor/model-catalog-store";
import {
  LEARNED_TEMPERATURE_TTL_MS,
  rememberSupportedTemperature,
  restoreLearnedTemperatures,
  tutorTemperatureFor,
  TUTOR_TEMPERATURE,
} from "../../../../server/services/tutor/model-profile";

describe("ModelCatalogStore", () => {
  let directory: string;
  let file: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "unosim-model-catalog-"));
    file = path.join(directory, "tutor", "model-catalog.json");
  });

  afterEach(async () => {
    await rm(directory, { recursive: true, force: true });
  });

  it("keeps cool-downs and learned temperatures across a restart, without any credential", async () => {
    const catalog = new ModelCatalog();
    catalog.record("store-model-a", "timeout", catalog.identityOf("secret-key-a"));
    catalog.record("store-model-a", "timeout", catalog.identityOf("secret-key-b"));
    rememberSupportedTemperature("store-model-t", 1);
    await new ModelCatalogStore(catalog, file).save();

    const text = await readFile(file, "utf8");
    expect(text).not.toContain("secret-key");
    expect(text).not.toContain(catalog.identityOf("secret-key-a"));

    const restarted = new ModelCatalog();
    await new ModelCatalogStore(restarted, file).load();
    expect(restarted.healthOf("store-model-a")).toBe("cooling-down");
    expect(tutorTemperatureFor("store-model-t")).toBe(1);
  });

  it("starts empty when the file is missing or invalid, and warns only for an invalid one", async () => {
    const warn = vi.fn();
    const catalog = new ModelCatalog();
    await new ModelCatalogStore(catalog, file, { warn }).load();
    expect(warn).not.toHaveBeenCalled();

    await new ModelCatalogStore(catalog, file).save();
    await writeFile(file, "{not json", "utf8");
    await new ModelCatalogStore(catalog, file, { warn }).load();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(catalog.toSnapshot().models).toEqual({});
  });

  it("writes once more when it stops", async () => {
    const catalog = new ModelCatalog();
    const store = new ModelCatalogStore(catalog, file);
    store.start(60_000);
    catalog.record("store-model-b", "success", catalog.identityOf("key"), 900);
    await store.stop();

    expect(JSON.parse(await readFile(file, "utf8"))).toMatchObject({ catalog: { models: { "store-model-b": { latenciesMs: [900] } } } });
  });

  it("ignores learned temperatures that are too old or malformed", () => {
    const now = Date.now();
    restoreLearnedTemperatures([
      { model: "store-old-model", temperature: 1, learnedAt: now - LEARNED_TEMPERATURE_TTL_MS },
      { model: "store-hot-model", temperature: 7, learnedAt: now },
      "text",
    ], now);

    expect(tutorTemperatureFor("store-old-model")).toBe(TUTOR_TEMPERATURE);
    expect(tutorTemperatureFor("store-hot-model")).toBe(TUTOR_TEMPERATURE);
  });
});
