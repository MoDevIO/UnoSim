import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { MAX_TUTOR_MODELS } from "@shared/tutor";
import { NO_CURATED_MODELS } from "../../../../server/services/tutor/curated-models";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { knownTutorProvider, offeredTutorProviders, tutorProviderInfo } from "../../../../server/services/tutor/provider-definitions";
import { parseTutorBaseUrl, parseTutorProviders } from "../../../../server/services/tutor/provider-settings";
import { TUTOR_PROVIDER_IDS, type TutorProviderId } from "@shared/tutor-providers";

const QUESTION = { model: "some-model", systemPrompt: "s", userPrompt: "u" };
const COMPLETION = { model: "some-model", choices: [{ message: { content: JSON.stringify({ question: "Warum?" }) } }] };
const modelList = (...ids: string[]) => ({ data: ids.map((id) => ({ id })) });

/** The client of a shipped provider whose requests are answered by `answers`, in order. */
function clientOf(id: TutorProviderId, ...answers: Response[]) {
  const fetchMock = vi.fn(async (_url: string, _init: RequestInit) => answers.shift()!);
  vi.stubGlobal("fetch", fetchMock);
  const catalog = new ModelCatalog();
  const client = new KiconnectProvider(catalog, NO_CURATED_MODELS, undefined, { definition: knownTutorProvider(id)!, temperatures: new Map() });
  return { client, catalog, urls: () => fetchMock.mock.calls.map(([url]) => url), bodyOf: (call: number) => JSON.parse(fetchMock.mock.calls[call]![1].body as string) };
}

afterEach(() => vi.unstubAllGlobals());

describe("differences between Tutor providers (ADR 0013)", () => {
  it("offers only released providers, limited by the operator, and hides the address from the browser", () => {
    expect(offeredTutorProviders(undefined).map(({ id }) => id)).toEqual(["kiconnect", "openrouter"]);
    expect(() => offeredTutorProviders(["openai"])).toThrow(/UNOSIM_TUTOR_PROVIDERS/);
    for (const id of TUTOR_PROVIDER_IDS) {
      expect(knownTutorProvider(id)?.baseUrl).toMatch(/^https:/);
      expect(tutorProviderInfo(knownTutorProvider(id)!)).not.toHaveProperty("baseUrl");
    }
    expect(knownTutorProvider("other")).toBeUndefined();
  });

  it("reads the operator's settings strictly", () => {
    expect(parseTutorProviders(undefined)).toBeUndefined();
    expect(parseTutorProviders(" , ")).toBeUndefined();
    expect(parseTutorProviders("kiconnect, openai")).toEqual(["kiconnect", "openai"]);
    expect(() => parseTutorProviders("kiconnect,typo")).toThrow(/typo/);
    for (const url of ["https://llm.example/v1", "http://127.0.0.1:9", "http://localhost:8080/v1", "http://[::1]:1"]) expect(parseTutorBaseUrl(url)).toBe(url);
    for (const url of ["http://llm.example/v1", "http://127.0.0.1.example/v1", "ftp://llm.example", "llm.example"]) expect(() => parseTutorBaseUrl(url)).toThrow(/https/);
  });

  it("does not follow a redirect, so the key stays with the provider", async () => {
    const paths: (string | undefined)[] = [];
    const server = http.createServer((req, res) => {
      paths.push(req.url);
      res.writeHead(307, { location: "/elsewhere" }).end();
    }).listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server.once("listening", resolve));
    try {
      const definition = { id: "mistral" as const, baseUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}/v1` };
      const client = new KiconnectProvider(new ModelCatalog(), NO_CURATED_MODELS, undefined, { definition, temperatures: new Map() });
      await expect(client.listModels("key")).rejects.toMatchObject({ kind: "provider-unavailable" });
      await expect(client.generateLearningQuestion(QUESTION, "key")).rejects.toMatchObject({ kind: "provider-unavailable" });
      expect(paths).toEqual(["/v1/models", "/v1/chat/completions"]);
    } finally {
      server.closeAllConnections();
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  });

  it.each([
    ["openrouter", 402, ""],
    ["openai", 429, '{"error":{"code":"insufficient_quota"}}'],
    ["anthropic", 400, '{"error":{"message":"Your credit balance is too low to access the API."}}'],
  ] as const)("reports an account without credit at %s (HTTP %i) and does not blame the model", async (id, status, text) => {
    const refusals = [1, 2].map(() => new Response(text, { status }));
    const { client, catalog } = clientOf(id, ...refusals);
    for (const key of ["key-a", "key-b"]) {
      await expect(client.generateLearningQuestion(QUESTION, key)).rejects.toMatchObject({ kind: "credit-exhausted" });
    }
    expect(catalog.healthOf(QUESTION.model)).toBe("healthy");
  });

  it("keeps an ordinary rate limit apart from missing credit", async () => {
    const { client } = clientOf("openai", new Response('{"error":{"code":"rate_limit_exceeded"}}', { status: 429, headers: { "retry-after": "7" } }));
    await expect(client.generateLearningQuestion(QUESTION, "key")).rejects.toMatchObject({ kind: "rate-limited", retryAfter: 7 });
  });

  it("reads Gemini's HTTP 400 for the model list as a refused key", async () => {
    const { client } = clientOf("gemini", new Response("Please pass a valid API key", { status: 400 }));
    await expect(client.listModels("key")).rejects.toMatchObject({ kind: "credential-invalid" });
  });

  it("leaves out OpenRouter's batch variants, routers and media models", async () => {
    const unusable = ["openai/gpt-4o-mini:batch", "openrouter/auto", "typesafe/jev-router", "google/lyria-4", "google/gemini-nano-banana-3", "google/gemini-2.5-flash-image", "openai/gpt-audio", "mistralai/voxtral-small-24b-2507", "meta-llama/llama-guard-4-12b"];
    const usable = ["openai/gpt-5.6-luna", "google/gemma-4-31b-it:free", "qwen/qwen4-35b-a3b:tee"];
    const { client } = clientOf("openrouter", Response.json({ data: {} }), Response.json(modelList(...unusable, ...usable)));
    await expect(client.listModels("key")).resolves.toEqual(usable);
  });

  it("checks the key at OpenRouter first, because its model list is public", async () => {
    const refused = clientOf("openrouter", new Response("", { status: 401 }));
    await expect(refused.client.listModels("key")).rejects.toMatchObject({ kind: "credential-invalid" });
    expect(refused.urls()).toEqual(["https://openrouter.ai/api/v1/key"]);

    const accepted = clientOf("openrouter", Response.json({ data: {} }), Response.json(modelList("vendor/model-a:free", "~vendor/latest")));
    expect(await accepted.client.listModels("key")).toEqual(["vendor/model-a:free"]);
  });

  it("reads every page of Anthropic's model list and sends no temperature", async () => {
    const { client, urls, bodyOf } = clientOf("anthropic",
      Response.json({ ...modelList("model-a"), has_more: true, last_id: "model-a" }),
      Response.json({ ...modelList("model-b"), has_more: false, last_id: "model-b" }),
      Response.json(COMPLETION));
    expect(await client.listModels("key")).toEqual(["model-a", "model-b"]);
    expect(urls()).toEqual(["https://api.anthropic.com/v1/models?limit=1000", "https://api.anthropic.com/v1/models?limit=1000&after_id=model-a"]);

    await client.generateLearningQuestion(QUESTION, "key");
    expect(bodyOf(2)).not.toHaveProperty("temperature");
  });

  it("stops paging when the provider never ends its list", async () => {
    const fetchMock = vi.fn(async () => Response.json({ ...modelList("model-a"), has_more: true, last_id: String(fetchMock.mock.calls.length) }));
    vi.stubGlobal("fetch", fetchMock);
    const client = new KiconnectProvider(new ModelCatalog(), NO_CURATED_MODELS, undefined, { definition: knownTutorProvider("anthropic")!, temperatures: new Map() });
    expect(await client.listModels("key")).toEqual(["model-a"]);
    expect(fetchMock).toHaveBeenCalledTimes(10);
  });

  it("caps a long list and leaves out models that cannot chat", async () => {
    const many = Array.from({ length: MAX_TUTOR_MODELS + 5 }, (_, index) => `model-${index}`);
    const { client } = clientOf("openai", Response.json(modelList("gpt-image-1", ...many)));
    const listed = await client.listModels("key");
    expect(listed).toHaveLength(MAX_TUTOR_MODELS);
    expect(listed[0]).toBe("model-0");
  });
});
