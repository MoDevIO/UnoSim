import { afterEach, describe, expect, it, vi } from "vitest";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";

function modelsResponse(ids: string[]): Response {
  return new Response(JSON.stringify({ data: ids.map((id) => ({ id })) }), { status: 200, headers: { "content-type": "application/json" } });
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("KiconnectProvider model list cache", () => {
  it("asks the provider once for two requests within 60 seconds", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchMock = vi.fn(async () => modelsResponse(["model-a"]));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new KiconnectProvider();

    expect(await provider.listModels("key-1")).toEqual(["model-a"]);
    vi.advanceTimersByTime(59_000);
    expect(await provider.listModels("key-1")).toEqual(["model-a"]);

    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("asks again after the 60 seconds are over", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    const fetchMock = vi.fn(async () => modelsResponse(["model-a"]));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new KiconnectProvider();

    await provider.listModels("key-1");
    vi.advanceTimersByTime(61_000);
    await provider.listModels("key-1");

    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("keeps the lists of different credentials apart", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) =>
      modelsResponse((init?.headers as Record<string, string>).Authorization.endsWith("key-1") ? ["model-1"] : ["model-2"]));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new KiconnectProvider();

    expect(await provider.listModels("key-1")).toEqual(["model-1"]);
    expect(await provider.listModels("key-2")).toEqual(["model-2"]);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("does not cache a failure", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response("no", { status: 503 }))
      .mockResolvedValueOnce(modelsResponse(["model-a"]));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new KiconnectProvider();

    await expect(provider.listModels("key-1")).rejects.toThrow();
    expect(await provider.listModels("key-1")).toEqual(["model-a"]);
  });
});
