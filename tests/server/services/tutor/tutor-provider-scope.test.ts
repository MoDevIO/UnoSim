import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CuratedModelSource } from "../../../../server/services/tutor/curated-model-source";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { ModelCatalogStore } from "../../../../server/services/tutor/model-catalog-store";
import { rememberSupportedTemperature, TUTOR_TEMPERATURE, tutorTemperatureFor, type LearnedTemperatures } from "../../../../server/services/tutor/model-profile";
import type { TutorProviderDefinition } from "../../../../server/services/tutor/provider-definitions";

const OTHER: TutorProviderDefinition = { id: "kiconnect", baseUrl: "https://other.example/v1" };
const MODEL = "scope-model";

function facts() {
  const temperatures: LearnedTemperatures = new Map();
  return { catalog: new ModelCatalog(), temperatures };
}

function failTwice(catalog: ModelCatalog): void {
  catalog.record(MODEL, "timeout", catalog.identityOf("key-a"));
  catalog.record(MODEL, "timeout", catalog.identityOf("key-b"));
}

describe("facts per Tutor provider (ADR 0013)", () => {
  let directory: string;
  let file: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "unosim-provider-scope-"));
    file = path.join(directory, "model-catalog.json");
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(directory, { recursive: true, force: true });
  });

  it("sends requests to the provider's own address and learns its temperature for it alone", async () => {
    const answers = [
      new Response(JSON.stringify({ error: { message: "'temperature' does not support 0.2. Only the default (1) value is supported." } }), { status: 400 }),
      Response.json({ model: MODEL, choices: [{ message: { content: JSON.stringify({ question: "Warum?" }) } }] }),
    ];
    const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => answers.shift()!);
    vi.stubGlobal("fetch", fetchMock);
    const { catalog, temperatures } = facts();
    const provider = new KiconnectProvider(catalog, new CuratedModelSource(), undefined, { definition: OTHER, temperatures });

    await provider.generateLearningQuestion({ model: MODEL, systemPrompt: "s", userPrompt: "u" }, "key");

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(Array(2).fill("https://other.example/v1/chat/completions"));
    expect(tutorTemperatureFor(MODEL, undefined, temperatures)).toBe(1);
    expect(tutorTemperatureFor(MODEL)).toBe(TUTOR_TEMPERATURE);
  });

  it("keeps the facts of each provider apart across a restart", async () => {
    const kiconnect = new ModelCatalog();
    const other = facts();
    failTwice(other.catalog);
    rememberSupportedTemperature(MODEL, 1, other.temperatures);
    await new ModelCatalogStore(kiconnect, file, undefined, new Map([["other", other]])).save();

    const restartedKiconnect = new ModelCatalog();
    const restartedOther = facts();
    await new ModelCatalogStore(restartedKiconnect, file, undefined, new Map([["other", restartedOther]])).load();

    expect(restartedKiconnect.healthOf(MODEL)).toBe("healthy");
    expect(restartedOther.catalog.healthOf(MODEL)).toBe("cooling-down");
    expect(tutorTemperatureFor(MODEL, undefined, restartedOther.temperatures)).toBe(1);
    expect(tutorTemperatureFor(MODEL)).toBe(TUTOR_TEMPERATURE);
  });

  it("reads a file from before ADR 0013 as facts about KI:connect", async () => {
    const before = new ModelCatalog();
    failTwice(before);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, JSON.stringify({ catalog: before.toSnapshot(), temperatures: [] }), "utf8");

    const kiconnect = new ModelCatalog();
    const other = facts();
    await new ModelCatalogStore(kiconnect, file, undefined, new Map([["other", other]])).load();

    expect(kiconnect.healthOf(MODEL)).toBe("cooling-down");
    expect(other.catalog.healthOf(MODEL)).toBe("healthy");
  });

  it("writes the old file format while KI:connect is the only provider", async () => {
    await new ModelCatalogStore(new ModelCatalog(), file).save();

    expect(Object.keys(JSON.parse(await readFile(file, "utf8")) as object).sort()).toEqual(["catalog", "temperatures"]);
  });
});
