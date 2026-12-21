import { afterEach, describe, expect, it, vi } from "vitest";
import { KiconnectProvider } from "../../../../server/services/tutor/kiconnect-provider";
import { TUTOR_TEMPERATURE, tutorTemperatureFor } from "../../../../server/services/tutor/model-profile";
import { config } from "../../../../server/config";
import { ModelCatalog } from "../../../../server/services/tutor/model-catalog";

/** Runs `run` while the operator approves `models` for Automatic. */
async function withAutoModels<T>(models: readonly string[], run: () => Promise<T>): Promise<T> {
  const tutorConfig = config.tutor as { autoModels: readonly string[] };
  const configured = tutorConfig.autoModels;
  tutorConfig.autoModels = models;
  try {
    return await run();
  } finally {
    tutorConfig.autoModels = configured;
  }
}

describe("KiconnectProvider", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("loads the current model list from the provider", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      data: [{ id: "pilot-model" }, { id: "pilot-model" }, { id: "second-model" }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(new KiconnectProvider().listModels("request-key")).resolves.toEqual([
      "pilot-model",
      "second-model",
    ]);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://chat.kiconnect.nrw/api/v1/models",
      expect.objectContaining({ headers: { Authorization: "Bearer request-key" } }),
    );
  });

  it("composes caller cancellation with the model-list timeout", async () => {
    const caller = new AbortController();
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<never>((_resolve, reject) => {
      const signal = init.signal;
      const timeout = setTimeout(() => reject(new Error("caller cancellation was not forwarded")), 250);
      signal?.addEventListener("abort", () => {
        clearTimeout(timeout);
        reject(signal.reason);
      }, { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = new KiconnectProvider().listModels("request-key", caller.signal);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const providerSignal = (fetchMock.mock.calls[0] as [string, RequestInit])[1].signal;
    caller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(providerSignal).not.toBe(caller.signal);
    expect(providerSignal?.aborted).toBe(true);
  });

  it("composes caller cancellation with the completion timeout", async () => {
    const caller = new AbortController();
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<never>((_resolve, reject) => {
      const signal = init.signal;
      const timeout = setTimeout(() => reject(new Error("caller cancellation was not forwarded")), 250);
      signal?.addEventListener("abort", () => {
        clearTimeout(timeout);
        reject(signal.reason);
      }, { once: true });
    }));
    vi.stubGlobal("fetch", fetchMock);

    const pending = new KiconnectProvider().generateLearningQuestion({
      model: "pilot-model",
      systemPrompt: "system",
      userPrompt: "user",
    }, "request-key", caller.signal);
    await vi.waitFor(() => expect(fetchMock).toHaveBeenCalledOnce());
    const providerSignal = (fetchMock.mock.calls[0] as [string, RequestInit])[1].signal;
    caller.abort();

    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    expect(providerSignal).not.toBe(caller.signal);
    expect(providerSignal?.aborted).toBe(true);
  });

  it("uses the server-configured OpenAI-compatible endpoint and parses structured JSON", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ data: [{ id: "pilot-model" }] }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({
        model: "pilot-model-resolved",
        choices: [{ message: { content: "```json\n{\"responseStyle\":\"normal\",\"feedback\":\"Deine Begründung geht in die richtige Richtung.\",\"answerRating\":\"4\",\"question\":\"Was ändert sich, wenn der Pegel erneut gesetzt wird?\",\"topic\":null,\"difficulty\":\"70\",\"mermaid\":null}\n```" } }],
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await withAutoModels(["pilot-model"], () => new KiconnectProvider().generateLearningQuestion({
      model: "auto",
      systemPrompt: "system",
      userPrompt: "user",
    }, "request-key"));

    expect(result).toEqual({
      model: "pilot-model-resolved",
      result: {
        feedback: "Deine Begründung geht in die richtige Richtung.",
        answerRating: 4,
        responseStyle: "normal",
        question: "Was ändert sich, wenn der Pegel erneut gesetzt wird?",
        difficulty: 70,
      },
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    const [url, init] = fetchMock.mock.calls[1] as [string, RequestInit];
    expect(url).toBe("https://chat.kiconnect.nrw/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer request-key");
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: "pilot-model",
      temperature: TUTOR_TEMPERATURE,
      messages: [
        { role: "system", content: "system" },
        { role: "user", content: "user" },
      ],
    });
    expect(JSON.parse(String(init.body))).not.toHaveProperty("response_format");
  });

  it("sends the temperature of the resolved model's profile: 1 for openai-gpt5.5, also when Automatic chose it", async () => {
    for (const requested of ["openai-gpt5.5", "auto"]) {
      const fetchMock = vi.fn(async (url: string, _init?: RequestInit) => new Response(JSON.stringify(url.endsWith("/models")
        ? { data: [{ id: "openai-gpt5.5" }] }
        : { model: "gpt-5.5-2026-04-24", choices: [{ message: { content: "{\"responseStyle\":\"normal\",\"question\":\"Was gibt der erste Durchlauf aus?\"}" } }] }), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await withAutoModels(["openai-gpt5.5"], () => new KiconnectProvider().generateLearningQuestion({ model: requested, systemPrompt: "system", userPrompt: "user" }, "request-key"));
      const body = JSON.parse(String((fetchMock.mock.calls.at(-1) as [string, RequestInit])[1].body));
      expect(body).toMatchObject({ model: "openai-gpt5.5", temperature: 1 });
    }
    expect(tutorTemperatureFor("openai-gpt5.4-mini")).toBe(TUTOR_TEMPERATURE);
  });

  it("sends temperature 1 to the GPT-5.6 models, which reject 0.2 since the KI:connect update", async () => {
    for (const model of ["openai-gpt-5.6-sol", "openai-gpt-5.6-luna"]) {
      const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => new Response(JSON.stringify(
        { model: `${model.slice("openai-".length)}-2026-07-09`, choices: [{ message: { content: "{\"responseStyle\":\"normal\",\"question\":\"Wie lange dauert ein Blinkzyklus?\"}" } }] },
      ), { status: 200 }));
      vi.stubGlobal("fetch", fetchMock);
      await new KiconnectProvider().generateLearningQuestion({ model, systemPrompt: "system", userPrompt: "user" }, "request-key");
      const body = JSON.parse(String((fetchMock.mock.calls.at(-1) as [string, RequestInit])[1].body));
      expect(body).toMatchObject({ model, temperature: 1 });
    }
    expect(tutorTemperatureFor("mistralai-mistral-small-4-119b-2603")).toBe(TUTOR_TEMPERATURE);
  });

  const QUESTION_BODY = JSON.stringify({ model: "returned-model", choices: [{ message: { content: "{\"responseStyle\":\"normal\",\"question\":\"Wie lange dauert ein Blinkzyklus?\"}" } }] });
  const TEMPERATURE_REFUSAL = JSON.stringify({ error: { message: "Upstream provider error: Unsupported value: 'temperature' does not support 0.2 with this model. Only the default (1) value is supported." } });
  const sentTemperatures = (fetchMock: { mock: { calls: unknown[][] } }) => fetchMock.mock.calls.map((call) => JSON.parse(String((call[1] as RequestInit).body)).temperature);

  it("reports a refused request (HTTP 400) as model-rejected-request, not as an invalid answer", async () => {
    // KI:connect answers a chat request to an embedding model with 400 (checked 2026-12-20).
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ error: { message: "The selected model does not support chat completions." } }), { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(new KiconnectProvider().generateLearningQuestion({ model: "rejecting-model-a", systemPrompt: "system", userPrompt: "user" }, "request-key"))
      .rejects.toMatchObject({ kind: "model-rejected-request" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("sends a refused request once more with the temperature the provider names, and keeps it for the model", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(TEMPERATURE_REFUSAL, { status: 400 }))
      .mockResolvedValue(new Response(QUESTION_BODY, { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const provider = new KiconnectProvider();
    const ask = () => provider.generateLearningQuestion({ model: "renamed-model-b", systemPrompt: "system", userPrompt: "user" }, "request-key");

    await expect(ask()).resolves.toMatchObject({ result: { question: "Wie lange dauert ein Blinkzyklus?" } });
    expect(sentTemperatures(fetchMock)).toEqual([TUTOR_TEMPERATURE, 1]);
    expect(tutorTemperatureFor("renamed-model-b")).toBe(1);

    fetchMock.mockResolvedValue(new Response(QUESTION_BODY, { status: 200 }));
    await ask();
    expect(sentTemperatures(fetchMock)).toEqual([TUTOR_TEMPERATURE, 1, 1]);
  });

  it("tries a supported temperature only once and keeps other refusals as they are", async () => {
    const fetchMock = vi.fn(async () => new Response(TEMPERATURE_REFUSAL, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(new KiconnectProvider().generateLearningQuestion({ model: "refusing-model-c", systemPrompt: "system", userPrompt: "user" }, "request-key"))
      .rejects.toMatchObject({ kind: "model-rejected-request", supportedTemperature: 1 });
    expect(sentTemperatures(fetchMock)).toEqual([TUTOR_TEMPERATURE, 1]);

    const otherRefusal = vi.fn(async () => new Response(JSON.stringify({ error: { message: "Only the default (1) value is supported for top_p." } }), { status: 400 }));
    vi.stubGlobal("fetch", otherRefusal);
    await expect(new KiconnectProvider().generateLearningQuestion({ model: "refusing-model-d", systemPrompt: "system", userPrompt: "user" }, "request-key"))
      .rejects.toMatchObject({ kind: "model-rejected-request", supportedTemperature: undefined });
    expect(otherRefusal).toHaveBeenCalledOnce();
    expect(tutorTemperatureFor("refusing-model-d")).toBe(TUTOR_TEMPERATURE);
  });

  it("requests JSON-object output and returns the response model with the parsed value", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      model: "judge-returned-model",
      choices: [{ message: { content: "{\"verdict\":\"supported\",\"score\":2}" } }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    const result = await new KiconnectProvider().generateStructuredResponse({
      model: "judge-requested-model",
      systemPrompt: "judge system",
      userPrompt: "judge user",
      temperature: 0,
    }, "request-key");

    expect(result).toEqual({
      model: "judge-returned-model",
      result: { verdict: "supported", score: 2 },
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://chat.kiconnect.nrw/api/v1/chat/completions");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer request-key");
    expect(JSON.parse(String(init.body))).toEqual({
      model: "judge-requested-model",
      temperature: 0,
      messages: [
        { role: "system", content: "judge system" },
        { role: "user", content: "judge user" },
      ],
      response_format: { type: "json_object" },
    });
  });

  it("preserves missing returned-model metadata instead of substituting the requested model", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "{\"ok\":true}" } }],
    }), { status: 200 })));

    await expect(new KiconnectProvider().generateStructuredResponse({
      model: "judge-requested-model",
      systemPrompt: "system",
      userPrompt: "user",
      temperature: 0,
    }, "request-key")).resolves.toEqual({ model: undefined, result: { ok: true } });
  });

  it("rejects a malformed structured JSON response as invalid-response", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      model: "judge-model",
      choices: [{ message: { content: "{not-json}" } }],
    }), { status: 200 })));

    await expect(new KiconnectProvider().generateStructuredResponse({
      model: "judge-model",
      systemPrompt: "system",
      userPrompt: "user",
      temperature: 0,
    }, "request-key")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("maps structured completion authentication errors through the provider error boundary", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 })));

    await expect(new KiconnectProvider().generateStructuredResponse({
      model: "judge-model",
      systemPrompt: "system",
      userPrompt: "user",
      temperature: 0,
    }, "request-key")).rejects.toMatchObject({ kind: "credential-invalid" });
  });

  it("maps structured completion aborts to provider-timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("fetch", vi.fn((_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
      init.signal?.addEventListener("abort", () => reject(new DOMException("Aborted", "AbortError")));
    })));

    const pending = new KiconnectProvider().generateStructuredResponse({
      model: "judge-model",
      systemPrompt: "system",
      userPrompt: "user",
      temperature: 0,
    }, "request-key");
    const timeoutAssertion = expect(pending).rejects.toMatchObject({ kind: "provider-timeout" });
    await vi.advanceTimersByTimeAsync(config.tutor.timeoutMs);

    await timeoutAssertion;
  });

  it("resolves Automatic to the first approved model the provider offers, never to an unapproved one", async () => {
    const offered = { data: [{ id: "mistralai-mistral-small-2503" }, { id: "qwen3-32b-instruct" }, { id: "llama-3.3-70b-instruct" }] };
    const fetchMock = vi.fn(async (url: string, init?: RequestInit) => new Response(JSON.stringify(url.endsWith("/models")
      ? offered
      : { model: JSON.parse(String(init?.body)).model, choices: [{ message: { content: "Welche Wirkung hat digitalWrite(13, HIGH)?" } }] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const ask = () => new KiconnectProvider().generateLearningQuestion({ model: "auto", systemPrompt: "system", userPrompt: "user" }, "request-key");

    await expect(withAutoModels(["not-offered", "llama-3.3-70b-instruct"], ask)).resolves.toMatchObject({ model: "llama-3.3-70b-instruct" });
    const generations = () => fetchMock.mock.calls.filter(([url]) => !url.endsWith("/models")).length;
    const before = generations();
    // No approved model is offered: no request reaches any other model, and a manual choice is the way out.
    await expect(withAutoModels(["openai-gpt5.5"], ask)).rejects.toMatchObject({ kind: "auto-model-unavailable" });
    await expect(withAutoModels([], ask)).rejects.toMatchObject({ kind: "auto-model-unavailable" });
    expect(generations()).toBe(before);
    await expect(withAutoModels([], () => new KiconnectProvider().generateLearningQuestion({ model: "qwen3-32b-instruct", systemPrompt: "system", userPrompt: "user" }, "request-key")))
      .resolves.toMatchObject({ model: "qwen3-32b-instruct" });
  });

  it("accepts normal text and text-part content when structured output is unavailable", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({
        model: "pilot-model",
        choices: [{ message: { content: [{ type: "text", text: "Welche Ausgabe erwartest du?" }] } }],
      }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(new KiconnectProvider().generateLearningQuestion({
      model: "pilot-model",
      systemPrompt: "system",
      userPrompt: "user",
    }, "request-key")).resolves.toMatchObject({
      result: { question: "Welche Ausgabe erwartest du?" },
    });
  });

  it("fails closed when the Tutor response omits resolved-model provenance", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      choices: [{ message: { content: "Welche Ausgabe erwartest du?" } }],
    }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(new KiconnectProvider().generateLearningQuestion({
      model: "pilot-model",
      systemPrompt: "system",
      userPrompt: "user",
    }, "request-key")).rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("maps provider authentication failures without exposing provider details", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("unauthorized", { status: 401 })));

    await expect(new KiconnectProvider().generateLearningQuestion({
      model: "pilot-model",
      systemPrompt: "system",
      userPrompt: "user",
    }, "request-key")).rejects.toMatchObject({ kind: "credential-invalid" });
  });

  describe("Automatic failover (ADR 0012)", () => {
    const offered = { data: [{ id: "model-a" }, { id: "model-b" }, { id: "model-c" }, { id: "model-d" }] };

    /** Answers the model list, fails the models in `failing` with the given status and answers the others. */
    function stubProvider(failing: Record<string, number>) {
      const fetchMock = vi.fn(async (url: string, init?: RequestInit) => {
        if (url.endsWith("/models")) return new Response(JSON.stringify(offered), { status: 200 });
        const model = JSON.parse(String(init?.body)).model as string;
        const status = failing[model];
        if (status !== undefined) return new Response("{}", { status });
        return new Response(JSON.stringify({ model, choices: [{ message: { content: "Was bewirkt digitalWrite(13, HIGH)?" } }] }), { status: 200 });
      });
      vi.stubGlobal("fetch", fetchMock);
      const askedModels = () => fetchMock.mock.calls.filter(([url]) => !url.endsWith("/models")).map(([, init]) => JSON.parse(String(init?.body)).model as string);
      return { fetchMock, askedModels };
    }

    const ask = (provider: KiconnectProvider, model = "auto", key = "request-key") =>
      provider.generateLearningQuestion({ model, systemPrompt: "system", userPrompt: "user" }, key);

    it("moves on to the next approved model when one fails for a reason of its own", async () => {
      const { askedModels } = stubProvider({ "model-a": 503, "model-b": 400 });
      const selected: string[] = [];
      const provider = new KiconnectProvider(new ModelCatalog());

      const result = await withAutoModels(["model-a", "model-b", "model-c"], () => provider.generateLearningQuestion({
        model: "auto", systemPrompt: "system", userPrompt: "user", onModelSelected: (model) => selected.push(model),
      }, "request-key"));

      expect(result.model).toBe("model-c");
      expect(askedModels()).toEqual(["model-a", "model-b", "model-c"]);
      expect(selected).toEqual(["model-a", "model-b", "model-c"]);
    });

    it("switches at most twice per request", async () => {
      const { askedModels } = stubProvider({ "model-a": 503, "model-b": 503, "model-c": 503 });

      await expect(withAutoModels(["model-a", "model-b", "model-c", "model-d"], () => ask(new KiconnectProvider(new ModelCatalog()))))
        .rejects.toMatchObject({ kind: "provider-unavailable" });
      expect(askedModels()).toEqual(["model-a", "model-b", "model-c"]);
    });

    it("does not switch on key, rate-limit or answer errors, and never for a manual choice", async () => {
      for (const [status, kind] of [[401, "credential-invalid"], [429, "rate-limited"]] as const) {
        const { askedModels } = stubProvider({ "model-a": status });
        await expect(withAutoModels(["model-a", "model-b"], () => ask(new KiconnectProvider(new ModelCatalog())))).rejects.toMatchObject({ kind });
        expect(askedModels()).toEqual(["model-a"]);
      }
      const { askedModels } = stubProvider({ "model-a": 503 });
      await expect(withAutoModels(["model-a", "model-b"], () => ask(new KiconnectProvider(new ModelCatalog()), "model-a")))
        .rejects.toMatchObject({ kind: "provider-unavailable" });
      expect(askedModels()).toEqual(["model-a"]);
    });

    it("skips a model that failed twice in a row for the same key on the next request", async () => {
      const { askedModels } = stubProvider({ "model-a": 503 });
      const provider = new KiconnectProvider(new ModelCatalog());
      const approved = ["model-a", "model-b"];

      await withAutoModels(approved, () => ask(provider));
      await withAutoModels(approved, () => ask(provider));
      expect(askedModels()).toEqual(["model-a", "model-b", "model-a", "model-b"]);

      await withAutoModels(approved, () => ask(provider));
      expect(askedModels().slice(4)).toEqual(["model-b"]);
      // Another key is not affected by the first key's failures alone.
      await withAutoModels(approved, () => ask(provider, "auto", "other-key"));
      expect(askedModels().slice(5)).toEqual(["model-a", "model-b"]);
    });

    it("does not start another model when the time budget is used up", async () => {
      const tutorConfig = config.tutor as { timeoutMs: number };
      const configured = tutorConfig.timeoutMs;
      tutorConfig.timeoutMs = 1_000;
      try {
        const fetchMock = vi.fn((url: string, init?: RequestInit) => url.endsWith("/models")
          ? Promise.resolve(new Response(JSON.stringify(offered), { status: 200 }))
          : new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => reject(Object.assign(new Error("aborted"), { name: "AbortError" })), { once: true });
          }));
        vi.stubGlobal("fetch", fetchMock);

        await expect(withAutoModels(["model-a", "model-b"], () => ask(new KiconnectProvider(new ModelCatalog()))))
          .rejects.toMatchObject({ kind: "provider-timeout" });
        // 2 × 1 s budget minus the first attempt leaves less than the minimum for a second model.
        expect(fetchMock.mock.calls.filter(([url]) => !url.endsWith("/models"))).toHaveLength(1);
      } finally {
        tutorConfig.timeoutMs = configured;
      }
    });
  });
});
