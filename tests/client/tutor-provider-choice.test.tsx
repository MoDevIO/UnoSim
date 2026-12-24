import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTutor, type TutorPanelState } from "@/hooks/use-tutor";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";

/** The learner's provider choice (ADR 0013, LearningQuestions 5, 7.2 and 10.9). */

const SKETCH = "void setup() { pinMode(13, OUTPUT); } void loop() {}";
const KICONNECT = { id: "kiconnect", name: "KI:connect.nrw", termsUrl: "https://kiconnect.example/terms" };
const OPENAI = { id: "openai", name: "OpenAI", termsUrl: "https://openai.example/terms" };
const OPENROUTER = { id: "openrouter", name: "OpenRouter", termsUrl: "https://openrouter.example/terms", broker: true };
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  localStorage.removeItem("unoTutorProvider");
});

type Handler = (body: Record<string, unknown>, signal: AbortSignal | null | undefined) => Response | Promise<Response>;

function mockServer(tutorProviders: unknown, handlers: Record<string, Handler> = {}) {
  const sent: { url: string; body: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/config") return json({ tutor: { provider: "kiconnect" }, tutorProviders });
    const body = JSON.parse(String(init?.body)) as Record<string, unknown>;
    sent.push({ url, body });
    const handler = handlers[url] ?? (() => json({ models: ["some-model"] }));
    return handler(body, init?.signal);
  });
  return sent;
}

async function tutorHook(expected: string) {
  const hook = renderHook(() => useTutor());
  await waitFor(() => expect(hook.result.current.config).toMatchObject({ provider: expected, providers: expect.arrayContaining([expect.anything()]) }));
  return hook.result;
}

async function loadWithKey(result: { current: TutorPanelState }, key: string) {
  act(() => result.current.setCredential(key));
  await act(async () => { await result.current.loadModels(); });
}

function renderSettings(overrides: Record<string, unknown>) {
  const setProvider = vi.fn();
  const tutor = {
    capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "kiconnect", providers: [KICONNECT] }, setProvider,
    credential: "key", setCredential: vi.fn(), clearCredential: vi.fn(), selectedModel: "auto", setSelectedModel: vi.fn(), lastUsedModel: null,
    configuredDifficulty: 30, effectiveDifficulty: 30, setConfiguredDifficulty: vi.fn(), availableModels: ["some-model"], modelsLoading: false, error: null,
    ...overrides,
  };
  render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
  return setProvider;
}

describe("useTutor provider choice", () => {
  it("starts another provider without key, models and model choice, and remembers only the provider", async () => {
    mockServer([KICONNECT, OPENAI]);
    const result = await tutorHook("kiconnect");
    await loadWithKey(result, "kiconnect-key");
    act(() => result.current.setSelectedModel("some-model"));

    act(() => result.current.setProvider?.("openai"));

    expect(result.current).toMatchObject({ credential: "", availableModels: [], selectedModel: "auto", config: { provider: "openai" } });
    expect(localStorage.getItem("unoTutorProvider")).toBe("openai");
    expect(JSON.stringify({ ...localStorage })).not.toContain("kiconnect-key");
  });

  it("keeps everything when the current provider is chosen again", async () => {
    mockServer([KICONNECT, OPENAI]);
    const result = await tutorHook("kiconnect");
    await loadWithKey(result, "kiconnect-key");
    act(() => result.current.setProvider?.("kiconnect"));
    expect(result.current).toMatchObject({ credential: "kiconnect-key", availableModels: ["some-model"] });
  });

  it("names the provider in every request, but not KI:connect", async () => {
    const sent = mockServer([KICONNECT, OPENAI], { "/api/tutor/question": () => json({ error: { code: "MODEL_UNAVAILABLE", message: "x" } }, 503) });
    const result = await tutorHook("kiconnect");
    await loadWithKey(result, "kiconnect-key");
    act(() => result.current.setProvider?.("openai"));
    await loadWithKey(result, "openai-key");
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    await act(async () => { await result.current.modelCheck?.start("some-model"); });

    const access = sent.filter(({ url }) => url !== "/api/tutor/aspects").map(({ url, body }) => [url, body.provider, body.credential]);
    expect(access).toEqual([
      ["/api/tutor/models", undefined, "kiconnect-key"],
      ["/api/tutor/models", "openai", "openai-key"],
      ["/api/tutor/question", "openai", "openai-key"],
      ["/api/tutor/model-check", "openai", "openai-key"],
    ]);
  });

  it("aborts the open request of the provider the learner leaves", async () => {
    let signal: AbortSignal | null | undefined;
    mockServer([KICONNECT, OPENAI], {
      "/api/tutor/question": (_body, requestSignal) => {
        signal = requestSignal;
        return new Promise<Response>((_resolve, reject) => {
          requestSignal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
        });
      },
    });
    const result = await tutorHook("kiconnect");
    act(() => result.current.setCredential("kiconnect-key"));
    act(() => { void result.current.generateQuestion(SKETCH); });
    await waitFor(() => expect(signal).toBeDefined());

    act(() => result.current.setProvider?.("openai"));

    expect(signal?.aborted).toBe(true);
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.error).toBeNull();
  });

  it("takes the remembered provider only while the server offers it", async () => {
    localStorage.setItem("unoTutorProvider", "openai");
    mockServer([KICONNECT, OPENAI]);
    await tutorHook("openai");
    cleanup();
    vi.restoreAllMocks();
    mockServer([KICONNECT]);
    await tutorHook("kiconnect");
  });

  it("clears a key entered before the server's list moved the provider away from KI:connect", async () => {
    let answerConfig: (response: Response) => void = () => undefined;
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise((resolve) => { answerConfig = resolve; }));
    const { result } = renderHook(() => useTutor());
    act(() => result.current.setCredential("early-key"));
    await act(async () => { answerConfig(json({ tutor: {}, tutorProviders: [OPENAI] })); });
    await waitFor(() => expect(result.current.config.provider).toBe("openai"));
    expect(result.current.credential).toBe("");
  });
});

/** Provider and key, or the model choice, open from the overview (LearningQuestions 10.8). */
const change = (row: "access" | "model") => fireEvent.click(screen.getByTestId(`tutor-${row}-row-change`));

describe("provider choice in the Tutor settings", () => {
  it("shows nothing new while KI:connect is the only provider", () => {
    renderSettings({});
    change("model");
    expect(screen.queryByTestId("tutor-model-search")).toBeNull();
    fireEvent.click(screen.getByTestId("tutor-settings-overview-back"));
    change("access");
    expect(screen.queryByTestId("tutor-provider-field")).toBeNull();
    expect(screen.getByTestId("tutor-transparency")).toHaveTextContent(/an KI:connect\.nrw übertragen\.$/);
  });

  it("offers the providers with terms and the learner's own responsibility", () => {
    const setProvider = renderSettings({ config: { provider: "openai", providers: [KICONNECT, OPENAI] } });
    expect(screen.getByTestId("tutor-access-row")).toHaveTextContent("OpenAI · Key eingegeben");
    change("access");
    const note = screen.getByTestId("tutor-provider-note");
    expect(note).toHaveTextContent("Ein Chat-Abo enthält meist keinen API-Zugang.");
    expect(note).toHaveTextContent("verantwortlich");
    expect(screen.getByRole("link", { name: "Bedingungen von OpenAI" })).toHaveAttribute("href", OPENAI.termsUrl);
    expect(screen.getByTestId("tutor-transparency")).toHaveTextContent("an OpenAI übertragen");

    fireEvent.change(screen.getByLabelText("Anbieter"), { target: { value: "kiconnect" } });
    expect(setProvider).toHaveBeenCalledWith("kiconnect");
  });

  it("says that a broker passes the sketch on", () => {
    renderSettings({ config: { provider: "openrouter", providers: [OPENROUTER] } });
    change("access");
    expect(screen.getByTestId("tutor-transparency")).toHaveTextContent("OpenRouter gibt ihn an den Betreiber des gewählten Modells weiter.");
    expect(screen.getByTestId("tutor-provider-note")).toBeInTheDocument();
  });

  it("narrows a long model list and keeps the chosen model in it", () => {
    const availableModels = Array.from({ length: 60 }, (_, index) => `vendor/model-${index}`);
    renderSettings({ availableModels, selectedModel: "vendor/model-7" });
    change("model");
    fireEvent.change(screen.getByTestId("tutor-model-search"), { target: { value: " MODEL-42 " } });
    const options = [...screen.getByLabelText<HTMLSelectElement>("Modell").options].map(({ value }) => value);
    expect(options).toEqual(["auto", "vendor/model-7", "vendor/model-42"]);
    expect(screen.getByTestId("tutor-model-matches")).toHaveTextContent("1 von 60 Modellen");
  });
});
