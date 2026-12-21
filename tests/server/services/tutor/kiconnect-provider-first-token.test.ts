import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";
import { config } from "../../../../server/config";

type TutorTimeouts = { timeoutMs: number; firstTokenMs: number; autoModels: readonly string[] };
const tutorConfig = config.tutor as TutorTimeouts;
const ANSWER = "Was bewirkt digitalWrite(13, HIGH)?";

const event = (model: string, delta: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  `data: ${JSON.stringify({ model, choices: [{ index: 0, delta, ...extra }] })}\n\n`;

/** The events of a complete answer of `model`, each sent `gapMs` after the one before. */
function answerEvents(model: string, gapMs: number): { readonly afterMs: number; readonly data: string }[] {
  return [
    event(model, { role: "assistant", content: "" }),
    event(model, { content: ANSWER.slice(0, 10) }),
    event(model, { content: ANSWER.slice(10) }),
    event(model, {}, { finish_reason: "stop" }),
    "data: [DONE]\n\n",
  ].map((data) => ({ afterMs: gapMs, data }));
}

/** An SSE response that sends `events` on (fake) timers and fails like fetch when `signal` aborts. */
function sseResponse(events: readonly { readonly afterMs: number; readonly data: string }[], signal?: AbortSignal | null): Response {
  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        controller.error(new DOMException("Aborted", "AbortError"));
      }, { once: true });
      const send = (index: number) => {
        if (index >= events.length) {
          controller.close();
          return;
        }
        timer = setTimeout(() => {
          controller.enqueue(encoder.encode(events[index].data));
          send(index + 1);
        }, events[index].afterMs);
      };
      send(0);
    },
  });
  return new Response(body, { status: 200, headers: { "content-type": "text/event-stream; charset=utf-8" } });
}

const sentBodies = (fetchMock: { mock: { calls: unknown[][] } }) => fetchMock.mock.calls
  .filter(([url]) => !String(url).endsWith("/models"))
  .map((call) => JSON.parse(String((call[1] as RequestInit).body)) as Record<string, unknown>);

const ask = (provider: KiconnectProvider, model: string, signal?: AbortSignal) =>
  provider.generateLearningQuestion({ model, systemPrompt: "system", userPrompt: "user" }, "request-key", signal);

describe("KiconnectProvider streaming with a first-token deadline (ADR 0012, P6)", () => {
  const saved = { ...tutorConfig };

  beforeEach(() => {
    vi.useFakeTimers();
    tutorConfig.timeoutMs = 30_000;
    tutorConfig.firstTokenMs = 15_000;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    Object.assign(tutorConfig, saved);
  });

  it("streams a Tutor question and returns the joined answer", async () => {
    const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model-resolved", 100), init?.signal));
    vi.stubGlobal("fetch", fetchMock);

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(pending).resolves.toMatchObject({ model: "pilot-model-resolved", result: { question: ANSWER } });
    expect(sentBodies(fetchMock)).toEqual([expect.objectContaining({ model: "pilot-model", stream: true })]);
  });

  it("does not stream structured responses", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ model: "judge", choices: [{ message: { content: "{\"ok\":true}" } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await new KiconnectProvider().generateStructuredResponse({ model: "judge", systemPrompt: "s", userPrompt: "u", temperature: 0 }, "request-key");

    expect(sentBodies(fetchMock)[0]).not.toHaveProperty("stream");
  });

  it("fails as a timeout when no event arrives within the first-token deadline", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model", 20_000), init?.signal)));

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    const assertion = expect(pending).rejects.toMatchObject({ kind: "provider-timeout" });
    await vi.advanceTimersByTimeAsync(15_000);

    await assertion;
  });

  it("applies the deadline also while fetch waits for the response headers", async () => {
    vi.stubGlobal("fetch", vi.fn((_url: string, init?: RequestInit) => new Promise<Response>((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")), { once: true });
    })));

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    const assertion = expect(pending).rejects.toMatchObject({ kind: "provider-timeout" });
    await vi.advanceTimersByTimeAsync(15_000);

    await assertion;
  });

  it("lets a slow but steady stream run past the first-token deadline", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model", 5_000), init?.signal)));

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    await vi.advanceTimersByTimeAsync(25_000);

    await expect(pending).resolves.toMatchObject({ model: "pilot-model", result: { question: ANSWER } });
  });

  it("still ends a running stream at the total timeout", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model", 8_000), init?.signal)));

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    const assertion = expect(pending).rejects.toMatchObject({ kind: "provider-timeout" });
    await vi.advanceTimersByTimeAsync(30_000);

    await assertion;
  });

  it("passes on a learner abort during the stream", async () => {
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model", 1_000), init?.signal)));
    const caller = new AbortController();

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model", caller.signal);
    const assertion = expect(pending).rejects.toMatchObject({ name: "AbortError" });
    await vi.advanceTimersByTimeAsync(1_500);
    caller.abort();

    await assertion;
  });

  it("lets Automatic move on early when a model misses the first-token deadline", async () => {
    tutorConfig.autoModels = ["model-a", "model-b"];
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
      if (url.endsWith("/models")) return new Response(JSON.stringify({ data: [{ id: "model-a" }, { id: "model-b" }] }), { status: 200 });
      const model = JSON.parse(String(init?.body)).model as string;
      return sseResponse(answerEvents(model, model === "model-a" ? 60_000 : 100), init?.signal);
    });
    vi.stubGlobal("fetch", fetchMock);
    const catalog = new ModelCatalog();

    const pending = ask(new KiconnectProvider(catalog), "auto");
    await vi.advanceTimersByTimeAsync(16_000);

    await expect(pending).resolves.toMatchObject({ model: "model-b" });
    expect(sentBodies(fetchMock).map(({ model }) => model)).toEqual(["model-a", "model-b"]);
  });

  it("does not arm the first-token deadline when it is not shorter than the total timeout", async () => {
    tutorConfig.firstTokenMs = 30_000;
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("pilot-model", 5_000), init?.signal)));

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "pilot-model");
    await vi.advanceTimersByTimeAsync(25_000);

    await expect(pending).resolves.toMatchObject({ model: "pilot-model" });
  });

  it("reads a plain JSON answer when the provider ignores stream", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ model: "pilot-model", choices: [{ message: { content: ANSWER } }] }), {
      status: 200, headers: { "content-type": "application/json" },
    })));

    await expect(ask(new KiconnectProvider(new ModelCatalog()), "pilot-model")).resolves.toMatchObject({ model: "pilot-model", result: { question: ANSWER } });
  });

  it("retries a temperature refusal with streaming", async () => {
    const refusal = { error: { message: "Unsupported value: 'temperature' does not support 0.2 with this model. Only the default (1) value is supported.", type: "invalid_request_error" } };
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify(refusal), { status: 400, headers: { "content-type": "application/json" } }))
      .mockImplementationOnce(async (_url: string, init?: RequestInit) => sseResponse(answerEvents("p6-temperature-model", 100), init?.signal));
    vi.stubGlobal("fetch", fetchMock);

    const pending = ask(new KiconnectProvider(new ModelCatalog()), "p6-temperature-model");
    await vi.advanceTimersByTimeAsync(1_000);

    await expect(pending).resolves.toMatchObject({ model: "p6-temperature-model" });
    expect(sentBodies(fetchMock).map(({ temperature, stream }) => ({ temperature, stream }))).toEqual([
      { temperature: 0.2, stream: true },
      { temperature: 1, stream: true },
    ]);
  });
});
