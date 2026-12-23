import { act, cleanup, fireEvent, render, renderHook, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";
import { useTutor } from "@/hooks/use-tutor";
import { writeTutorLanguage } from "@/lib/tutor-language";

/** Recommendations before the full list and the cost hint (ADR 0014, LearningQuestions 7.2 and 10.9). */

const FILLERS = Array.from({ length: 60 }, (_, index) => `${index % 2 ? "zeta" : "alpha"}/model-${index}`);
const MODELS = ["openai/luna", "google/flash", ...FILLERS];
const STATUS = [
  { model: "openai/luna", role: "approved", health: "healthy", usdPer100Requests: 0.08 },
  { model: "google/flash", role: "checked", health: "cooling-down", usdPer100Requests: 0.004 },
  { model: "alpha/model-0", role: "other", health: "healthy", usdPer100Requests: 0 },
  { model: "zeta/model-1", role: "other", health: "healthy" },
];
const RECOMMENDED = [
  { model: "openai/luna", evidence: "approved", name: "Luna", hint: "fast" },
  { model: "google/flash", evidence: "checked" },
];

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  act(() => writeTutorLanguage("de"));
});

function settings(overrides: Record<string, unknown> = {}) {
  const setSelectedModel = vi.fn();
  const tutor = {
    capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "openrouter" }, credential: "key", setCredential: vi.fn(),
    clearCredential: vi.fn(), selectedModel: "auto", setSelectedModel, lastUsedModel: null, configuredDifficulty: 30, effectiveDifficulty: 30,
    setConfiguredDifficulty: vi.fn(), availableModels: MODELS, modelsLoading: false, error: null, modelStatus: STATUS, recommendedModels: RECOMMENDED,
    automaticPreview: { model: "openai/luna", substitute: false },
    modelCheck: { run: null, start: vi.fn(), cancel: vi.fn() },
    ...overrides,
  };
  render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
  return setSelectedModel;
}

const allModels = () => screen.getByTestId<HTMLDetailsElement>("tutor-all-models");

describe("model choice for a long list", () => {
  it("leads with Automatic and the recommendations, each with evidence, hint and cost", () => {
    const setSelectedModel = settings();
    const group = screen.getByRole("group", { name: "Modellwahl" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(screen.getByRole("radio", { name: "Automatisch (empfohlen)" })).toBeChecked();
    expect(screen.getByRole("radio", { name: "Automatisch (empfohlen)" })).toHaveAccessibleDescription("nutzt zurzeit openai/luna · ca. 0,08\u00a0$ je 100 Anfragen");
    expect(screen.getByRole("radio", { name: "Luna" })).toHaveAccessibleDescription("fachlich geprüft · schnell · ca. 0,08\u00a0$ je 100 Anfragen · openai/luna");
    expect(screen.getByRole("radio", { name: "google/flash" }))
      .toHaveAccessibleDescription("Grundprüfung bestanden, nicht fachlich geprüft – pausiert · unter 0,01\u00a0$ je 100 Anfragen");
    expect(allModels().open).toBe(false);
    expect(allModels()).toHaveTextContent("Alle 62 Modelle – für Erfahrene");
    expect(screen.getByTestId("tutor-model-cost-note")).toHaveTextContent("Schätzungen");

    fireEvent.click(screen.getByRole("radio", { name: "Luna" }));
    expect(setSelectedModel).toHaveBeenCalledWith("openai/luna");
  });

  it("groups the full list with the free models first, then by vendor, and names the known costs there", () => {
    settings();
    const select = screen.getByLabelText<HTMLSelectElement>("Modell");
    expect([...select.querySelectorAll("optgroup")].map(({ label }) => label)).toEqual(["Kostenlose Modelle", "alpha", "google", "openai", "zeta"]);
    expect(select.querySelector('option[value="alpha/model-0"]')).toHaveTextContent("alpha/model-0 – laut Preisliste kostenlos");
    expect(select.querySelector('option[value="zeta/model-1"]')?.textContent).toBe("zeta/model-1");
    expect([...select.querySelectorAll("optgroup")[0].children].map((option) => option.getAttribute("value"))).toEqual(["alpha/model-0"]);
    expect(select.options).toHaveLength(MODELS.length + 1);
  });

  it("has no group of free models when the provider lists none", () => {
    settings({ modelStatus: STATUS.filter(({ usdPer100Requests }) => usdPer100Requests !== 0) });
    const groups = screen.getByLabelText("Modell").querySelectorAll("optgroup");
    expect([...groups].map(({ label }) => label)).toEqual(["alpha", "google", "openai", "zeta"]);
  });

  it("shows a model from the full list as a further choice with a warning and the model check", () => {
    settings({ selectedModel: "zeta/model-1" });
    const chosen = screen.getByRole("radio", { name: "zeta/model-1" });
    expect(chosen).toBeChecked();
    expect(chosen).toHaveAccessibleDescription(/aus der Liste gewählt.*Antworten falsch bewerten/);
    expect(screen.getByTestId("tutor-model-check-start")).toBeInTheDocument();
  });

  it("opens the full list below a notice when no model has been checked", () => {
    settings({ modelStatus: [], recommendedModels: [], automaticPreview: { model: null, substitute: false } });
    expect(allModels().open).toBe(true);
    const notice = screen.getByTestId("tutor-no-recommendation");
    expect(notice).toHaveTextContent("noch keine geprüften Modelle");
    expect(notice).toHaveTextContent("selbst eins aussuchen und damit experimentieren");
    expect(notice.compareDocumentPosition(allModels()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(allModels()).toHaveTextContent("Alle 62 Modelle");
    expect(allModels()).not.toHaveTextContent("für Erfahrene");
    expect(screen.getByRole("radio", { name: "Automatisch (empfohlen)" })).toHaveAccessibleDescription("zurzeit kein Modell verfügbar");
    expect(screen.queryByTestId("tutor-model-cost-note")).toBeNull();
  });

  it("blocks the choice while the list loads", () => {
    settings({ modelsLoading: true });
    for (const radio of screen.getAllByRole("radio")) expect(radio).toBeDisabled();
    expect(screen.getByLabelText("Modell")).toBeDisabled();
  });

  it("speaks English when the Tutor does", () => {
    act(() => writeTutorLanguage("en"));
    settings();
    expect(screen.getByRole("group", { name: "Model choice" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Luna" })).toHaveAccessibleDescription("checked for subject accuracy · fast · about $0.08 per 100 requests · openai/luna");
    expect(screen.getByTestId("tutor-model-cost-note")).toHaveTextContent("estimates");
  });
});

describe("model choice for a short list", () => {
  it("stays a plain select field", () => {
    settings({ availableModels: MODELS.slice(0, 49) });
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByTestId("tutor-all-models")).toBeNull();
    expect(screen.getByLabelText<HTMLSelectElement>("Modell").options).toHaveLength(50);
  });
});

describe("useTutor recommendations", () => {
  it("takes them from the model list and drops them when a list cannot be loaded", async () => {
    const answers = [
      new Response(JSON.stringify({ models: ["openai/luna"], recommended: RECOMMENDED.slice(0, 1) })),
      new Response(JSON.stringify({ error: { code: "PROVIDER_ERROR", message: "x" } }), { status: 502 }),
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => (
      String(input) === "/api/tutor/models" ? answers.shift()! : new Response(JSON.stringify({ tutor: { provider: "kiconnect" } }))
    ));
    const { result } = renderHook(() => useTutor());
    act(() => result.current.setCredential("key"));
    await act(async () => { await result.current.loadModels(); });
    expect(result.current.recommendedModels).toEqual(RECOMMENDED.slice(0, 1));
    await act(async () => { await result.current.loadModels(); });
    expect(result.current.recommendedModels).toEqual([]);
  });
});
