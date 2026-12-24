import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTutor } from "@/hooks/use-tutor";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";
import { TutorErrorNotice } from "@/components/simulator/tutor-panel-status";

/** Model status, `Automatic` preview, substitute marker and the way out with `Automatic` (ADR 0012, P4). */

const SKETCH = "void setup() { pinMode(13, OUTPUT); } void loop() {}";
const QUESTION = "Was bewirkt pinMode(13, OUTPUT)?";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const MODELS = {
  models: ["approved-model", "vendor-small", "other-model"],
  modelStatus: [
    { model: "approved-model", role: "approved", health: "cooling-down" },
    { model: "vendor-small", role: "fallback", health: "healthy" },
    { model: "other-model", role: "other", health: "healthy" },
  ],
  automatic: { model: "vendor-small", substitute: true },
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function mockServer(handlers: Record<string, (body: Record<string, unknown>) => Response>) {
  const bodies: { url: string; body: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {};
    bodies.push({ url, body });
    if (url === "/api/config") return json({ tutor: { provider: "kiconnect" } });
    const handler = handlers[url];
    if (!handler) throw new Error(`Unexpected request ${url}`);
    return handler(body);
  });
  return bodies;
}

async function hookWithModels() {
  const hook = renderHook(() => useTutor());
  act(() => hook.result.current.setCredential("personal-key"));
  await act(async () => { await hook.result.current.loadModels(); });
  return hook;
}

function settings(overrides: Record<string, unknown>) {
  const tutor = {
    capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "kiconnect" },
    credential: "key", setCredential: vi.fn(), clearCredential: vi.fn(), selectedModel: "auto", setSelectedModel: vi.fn(), lastUsedModel: null,
    configuredDifficulty: 30, effectiveDifficulty: 30, setConfiguredDifficulty: vi.fn(), availableModels: MODELS.models, modelsLoading: false,
    modelStatus: MODELS.modelStatus, automaticPreview: MODELS.automatic, error: null,
    ...overrides,
  };
  render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
}

describe("useTutor model status (ADR 0012, P4)", () => {
  it("keeps the model status and the Automatic preview of the model list", async () => {
    mockServer({ "/api/tutor/models": () => json(MODELS) });
    const { result } = await hookWithModels();

    expect(result.current.modelStatus).toEqual(MODELS.modelStatus);
    expect(result.current.automaticPreview).toEqual(MODELS.automatic);
  });

  it("accepts a model list without status from an older server", async () => {
    mockServer({ "/api/tutor/models": () => json({ models: ["approved-model"] }) });
    const { result } = await hookWithModels();

    expect(result.current.availableModels).toEqual(["approved-model"]);
    expect(result.current.modelStatus).toEqual([]);
    expect(result.current.automaticPreview).toBeNull();
  });

  it("remembers whether the last answer came from a substitute model", async () => {
    const substitute = [true, false];
    mockServer({
      "/api/tutor/models": () => json(MODELS),
      "/api/tutor/question": () => json({ question: QUESTION, provider: "kiconnect", model: "vendor-small", ...(substitute.shift() ? { modelSubstitute: true } : {}) }),
    });
    const { result } = await hookWithModels();

    await act(async () => { await result.current.generateQuestion(SKETCH); });
    expect(result.current.lastAnswerSubstitute).toBe(true);
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    expect(result.current.lastAnswerSubstitute).toBe(false);
  });

  it("repeats a request that failed with a manual model with Automatic, and keeps Automatic selected", async () => {
    const bodies = mockServer({
      "/api/tutor/models": () => json(MODELS),
      "/api/tutor/question": (body) => body.model
        ? json({ error: { code: "MODEL_REQUEST_REJECTED", message: "Das Modell hat die Anfrage abgelehnt." } }, 400)
        : json({ question: QUESTION, provider: "kiconnect", model: "vendor-small" }),
    });
    const { result } = await hookWithModels();
    act(() => result.current.setSelectedModel("other-model"));
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    expect(result.current.errorCode).toBe("MODEL_REQUEST_REJECTED");

    const retry = result.current.retryWithAutomaticFor?.(SKETCH);
    expect(retry).toEqual(expect.any(Function));
    act(() => retry?.());

    await waitFor(() => expect(result.current.question?.question).toBe(QUESTION));
    const questions = bodies.filter(({ url }) => url === "/api/tutor/question").map(({ body }) => body.model);
    expect(questions).toEqual(["other-model", undefined]);
    expect(result.current.selectedModel).toBe("auto");
    expect(result.current.error).toBeNull();
  });

  it("keeps the provider's limit while the settings load the models, until another model is chosen", async () => {
    mockServer({
      "/api/tutor/models": () => json(MODELS),
      "/api/tutor/question": () => json({ error: { code: "PROVIDER_RATE_LIMITED", message: "x" } }, 429),
    });
    const { result } = await hookWithModels();
    act(() => result.current.setSelectedModel("other-model"));
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    await act(async () => { await result.current.loadModels(); });
    expect(result.current.error).toContain("Der Anbieter nimmt gerade keine weiteren Anfragen an");
    expect(result.current.retryWithAutomaticFor?.(SKETCH)).toEqual(expect.any(Function));

    act(() => result.current.setSelectedModel("other-model"));
    expect(result.current.errorCode).toBe("PROVIDER_RATE_LIMITED");
    act(() => result.current.setSelectedModel("auto"));
    expect(result.current.error).toBeNull();
  });

  it("keeps the limit of UnoSim when another model is chosen, and drops it with another key", async () => {
    mockServer({
      "/api/tutor/models": () => json(MODELS),
      "/api/tutor/question": () => json({ error: { code: "RATE_LIMITED", message: "x" } }, 429),
    });
    const { result } = await hookWithModels();
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    act(() => result.current.setSelectedModel("other-model"));
    expect(result.current.error).toContain("Es gilt auf diesem UnoSim-Server");
    act(() => result.current.setCredential("another-key"));
    expect(result.current.error).toBeNull();
  });

  it("offers no repeat with Automatic when Automatic failed or another model would not help", async () => {
    const codes = ["PROVIDER_TIMEOUT", "RATE_LIMITED"];
    mockServer({
      "/api/tutor/models": () => json(MODELS),
      "/api/tutor/question": () => json({ error: { code: codes.shift(), message: "Fehler." } }, 503),
    });
    const { result } = await hookWithModels();

    await act(async () => { await result.current.generateQuestion(SKETCH); });
    expect(result.current.errorCode).toBe("PROVIDER_TIMEOUT");
    expect(result.current.retryWithAutomaticFor?.(SKETCH)).toBeNull();

    act(() => result.current.setSelectedModel("other-model"));
    await act(async () => { await result.current.generateQuestion(SKETCH); });
    expect(result.current.errorCode).toBe("RATE_LIMITED");
    expect(result.current.retryWithAutomaticFor?.(SKETCH)).toBeNull();
  });
});

/** The model choice opens from the overview (LearningQuestions 10.8). */
const openModelView = () => fireEvent.click(screen.getByTestId("tutor-model-row-change"));

describe("Tutor settings: model status (ADR 0012, P4)", () => {
  it("previews the model Automatic would ask and marks substitute and paused models", () => {
    settings({});
    expect(screen.getByTestId("tutor-model-row")).toHaveTextContent("Automatisch (vendor-small)");
    expect(screen.getByTestId("tutor-automatic-substitute")).toHaveTextContent("Ersatzmodell");
    openModelView();
    const options = [...screen.getByLabelText("Modell").querySelectorAll("option")].map((option) => option.textContent);

    expect(options).toEqual(["Automatisch (vendor-small)", "approved-model – pausiert", "vendor-small – Ersatz", "other-model"]);
  });

  it("shows plain Automatic and no substitute note without a preview", () => {
    settings({ modelStatus: undefined, automaticPreview: undefined });
    expect(screen.getByTestId("tutor-model-row")).toHaveTextContent("Automatisch");
    expect(screen.queryByTestId("tutor-automatic-substitute")).not.toBeInTheDocument();
    openModelView();
    const options = [...screen.getByLabelText("Modell").querySelectorAll("option")].map((option) => option.textContent);

    expect(options).toEqual(["Automatisch", "approved-model", "vendor-small", "other-model"]);
  });

  it("marks the last answer of a substitute model", () => {
    settings({ lastUsedModel: "vendor-small", lastAnswerSubstitute: true });

    expect(screen.getByTestId("tutor-model-in-use"))
      .toHaveTextContent("Letzte Antwort von vendor-small (Ersatzmodell, nicht fachlich geprüft) (von „Automatisch“ gewählt)");
  });
});

describe("order of a short model list (LearningQuestions 7.2)", () => {
  it("puts the models Automatic uses first and keeps the provider's order within a role", () => {
    const status = (model: string, role: string, passed?: boolean) =>
      ({ model, role, health: "healthy", ...(passed === undefined ? {} : { check: { passed, checkedAt: "2026-12-24T00:00:00.000Z" } }) });
    const modelStatus = [
      status("z-other", "other"), status("failed-substitute", "fallback", false), status("checked", "checked", true),
      status("substitute-b", "fallback"), status("substitute-a", "fallback"), status("approved", "approved"),
    ];
    const tutor = {
      capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "kiconnect" }, credential: "key", selectedModel: "auto",
      setSelectedModel: vi.fn(), configuredDifficulty: 30, effectiveDifficulty: 30, modelsLoading: false, error: null, modelStatus,
      availableModels: ["unknown", ...modelStatus.map(({ model }) => model)], automaticPreview: { model: "approved", substitute: false },
    };
    render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
    fireEvent.click(screen.getByTestId("tutor-model-row-change"));

    const values = [...screen.getByLabelText("Modell").querySelectorAll("option")].map((option) => option.value);
    expect(values).toEqual(["auto", "approved", "substitute-b", "substitute-a", "checked", "unknown", "z-other", "failed-substitute"]);
  });
});

describe("Tutor error notice: repeat with Automatic (LearningQuestions 10.7)", () => {
  const tutor = { error: "Das Modell hat die Anfrage abgelehnt.", errorCode: "MODEL_REQUEST_REJECTED", isLoading: false, failedRequest: "question", capabilities: { canUseTutor: true }, credential: "key" };
  const actions = { startQuestion: vi.fn(), startNewRound: vi.fn(), submitAnswer: vi.fn(), requestSupport: vi.fn(), chooseAspect: vi.fn(), openSettings: vi.fn(), continueToNextQuestion: vi.fn(), retry: vi.fn() };

  it("offers the repeat with Automatic next to the usual way out", () => {
    const retryWithAutomatic = vi.fn();
    render(<TutorErrorNotice tutor={tutor as never} actions={{ ...actions, retryWithAutomatic }} />);

    expect(screen.getByTestId("tutor-error-action")).toHaveTextContent("Modell wählen");
    fireEvent.click(screen.getByTestId("tutor-error-automatic"));
    expect(retryWithAutomatic).toHaveBeenCalledOnce();
    expect(screen.getByTestId("tutor-error-automatic")).toHaveTextContent("Mit „Automatisch“ erneut versuchen");
  });

  it("offers no repeat with Automatic where it does not help", () => {
    render(<TutorErrorNotice tutor={tutor as never} actions={{ ...actions, retryWithAutomatic: null }} />);

    expect(screen.queryByTestId("tutor-error-automatic")).not.toBeInTheDocument();
  });
});
