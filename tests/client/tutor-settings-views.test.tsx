import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";
import { writeTutorLanguage } from "@/lib/tutor-language";

/** First setup, overview and the subviews behind it (LearningQuestions 10.8). */

const OPENROUTER = { id: "openrouter", name: "OpenRouter", termsUrl: "https://openrouter.example/terms", broker: true };
const LOADED = {
  credential: "key",
  availableModels: ["openai/luna", "vendor/other"],
  modelStatus: [
    { model: "openai/luna", role: "approved", health: "healthy", usdPer100Requests: 0.08 },
    { model: "vendor/other", role: "other", health: "healthy" },
  ],
  recommendedModels: [{ model: "openai/luna", evidence: "approved", name: "Luna" }],
  automaticPreview: { model: "openai/luna", substitute: false },
};

afterEach(() => {
  cleanup();
  act(() => writeTutorLanguage("de"));
  localStorage.clear();
});

function settings(initial: Record<string, unknown> = {}) {
  const onApply = vi.fn();
  const view = (overrides: Record<string, unknown>) => {
    const tutor = {
      capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "openrouter", providers: [OPENROUTER] }, setProvider: vi.fn(),
      credential: "", setCredential: vi.fn(), clearCredential: vi.fn(), selectedModel: "auto", setSelectedModel: vi.fn(), lastUsedModel: null,
      configuredDifficulty: 30, effectiveDifficulty: 34, setConfiguredDifficulty: vi.fn(), availableModels: [], modelsLoading: false, error: null,
      ...overrides,
    };
    return <TutorSettingsView tutor={tutor as never} onApply={onApply} />;
  };
  const { rerender } = render(view(initial));
  return { onApply, update: (overrides: Record<string, unknown>) => rerender(view(overrides)) };
}

const heading = (name: string) => screen.getByRole("heading", { level: 2, name });

describe("first setup", () => {
  it("asks for provider and key only, with the note on transmission, responsibility and terms", () => {
    const { onApply } = settings();

    expect(heading("Tutor einrichten")).toBeInTheDocument();
    expect(screen.getByLabelText("Anbieter")).toBeInTheDocument();
    expect(screen.getByLabelText("API-Key", { selector: "input" })).toBeInTheDocument();
    expect(screen.getByTestId("tutor-transparency")).toHaveTextContent("OpenRouter gibt ihn an den Betreiber des gewählten Modells weiter.");
    expect(screen.getByTestId("tutor-provider-note")).toHaveTextContent("verantwortlich");
    expect(screen.getByRole("link", { name: "Bedingungen von OpenRouter" })).toBeInTheDocument();
    for (const later of ["tutor-model-row", "tutor-effective-difficulty", "tutor-aspect-planning"]) expect(screen.queryByTestId(later)).toBeNull();

    fireEvent.click(screen.getByTestId("tutor-settings-back"));
    expect(onApply).toHaveBeenCalledOnce();
  });

  it("offers the language, so that nobody has to finish the setup in one they do not read", () => {
    settings();
    fireEvent.change(screen.getByTestId("tutor-language"), { target: { value: "en" } });
    expect(heading("Set up Tutor")).toBeInTheDocument();
  });

  it("keeps the key field while the key is checked and leads to the overview once it works", () => {
    const { update } = settings();
    const field = screen.getByLabelText("API-Key", { selector: "input" });
    field.focus();
    update({ credential: "key", modelsLoading: true });
    expect(field).toHaveFocus();
    expect(screen.getByTestId("tutor-key-checking")).toHaveTextContent("Der Key wird geprüft");

    update(LOADED);

    expect(heading("Einstellungen")).toHaveFocus();
    expect(screen.getByTestId("tutor-model-row")).toHaveTextContent("Automatisch (Luna)");
  });

  it("stays with the key and shows the failure when the key does not work", () => {
    const { update } = settings();
    update({ credential: "wrong", modelsLoading: true });
    update({ credential: "wrong", error: "Der API-Key wurde abgelehnt." });

    expect(heading("Tutor einrichten")).toBeInTheDocument();
    expect(screen.getByLabelText("API-Key", { selector: "input" })).toHaveValue("wrong");
    expect(screen.getByRole("alert")).toHaveTextContent("abgelehnt");
  });

  it("opens the model choice when the provider has no checked model", () => {
    const { update } = settings();
    update({ ...LOADED, modelStatus: [], recommendedModels: [], automaticPreview: { model: null, substitute: false } });
    expect(heading("Modell wählen")).toHaveFocus();
  });
});

describe("overview", () => {
  it("shows what applies and opens each choice on demand", () => {
    settings(LOADED);

    expect(screen.getByTestId("tutor-access-row")).toHaveTextContent("OpenRouter · Key eingegeben");
    expect(screen.queryByLabelText("API-Key", { selector: "input" })).toBeNull();
    expect(screen.queryByLabelText("Modell")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Zugang ändern" }));
    expect(heading("Zugang")).toHaveFocus();
    expect(screen.queryByTestId("tutor-settings-back")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Einstellungen" }));
    expect(heading("Einstellungen")).toHaveFocus();
    fireEvent.click(screen.getByRole("button", { name: "Modell ändern" }));
    expect(heading("Modell wählen")).toHaveFocus();
  });

  it("explains a setting on demand and keeps the explanation as its description", () => {
    settings(LOADED);
    const difficulty = screen.getByLabelText("Startschwierigkeit (1–100)");
    expect(difficulty).toHaveAccessibleDescription(/aktuell 34 .*1 ist sehr leicht, 100 sehr schwer/);

    const toggle = screen.getByRole("button", { name: "Erklärung zu „Nach Aspekten des Sketches fragen“" });
    const help = screen.getByText(/Der Tutor wählt seine Fragen nach den Aspekten/);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(help).not.toBeVisible();
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(help).toBeVisible();
  });

  it("keeps transmission, key, terms and costs in one closed place", () => {
    settings(LOADED);
    const notes = screen.getByTestId<HTMLDetailsElement>("tutor-settings-notes");

    expect(notes.open).toBe(false);
    expect(notes.querySelector("summary")).toHaveTextContent("Datenschutz, Kosten und Bedingungen");
    for (const note of ["tutor-transparency", "tutor-provider-note", "tutor-model-cost-note"]) expect(notes).toContainElement(screen.getByTestId(note));
    expect(notes).toContainElement(screen.getByRole("link", { name: "Bedingungen von OpenRouter" }));
  });

  it("returns to the setup when the key is gone", () => {
    const { update } = settings(LOADED);
    update({});
    expect(heading("Tutor einrichten")).toHaveFocus();
  });
});

describe("access", () => {
  it("returns to the overview once another key works", () => {
    const { update } = settings(LOADED);
    fireEvent.click(screen.getByTestId("tutor-access-row-change"));
    update({ credential: "another-key", modelsLoading: true });
    expect(heading("Zugang")).toBeInTheDocument();
    update({ ...LOADED, credential: "another-key" });
    expect(heading("Einstellungen")).toBeInTheDocument();
  });
});

describe("a failure in the settings", () => {
  const BUSY = { ...LOADED, selectedModel: "vendor/other", error: "Das Modell ist ausgelastet.", errorCode: "PROVIDER_RATE_LIMITED", failedRequest: "question" };

  it("stands at the model that caused it, and Automatic is the way out", () => {
    const setSelectedModel = vi.fn();
    settings({ ...BUSY, setSelectedModel });
    expect(screen.getByTestId("tutor-model-row")).toContainElement(screen.getByRole("alert"));

    fireEvent.click(screen.getByRole("button", { name: "Automatisch verwenden" }));
    expect(setSelectedModel).toHaveBeenCalledExactlyOnceWith("auto");
  });

  it("offers no Automatic where it failed itself or has no model", () => {
    const { update } = settings({ ...BUSY, selectedModel: "auto" });
    expect(screen.getByTestId("tutor-model-row")).toContainElement(screen.getByRole("alert"));
    expect(screen.queryByTestId("tutor-settings-use-automatic")).toBeNull();
    update({ ...BUSY, automaticPreview: { model: null, substitute: false } });
    expect(screen.queryByTestId("tutor-settings-use-automatic")).toBeNull();
  });

  it("stays in view in the model choice, where Automatic is the first option", () => {
    settings(BUSY);
    fireEvent.click(screen.getByTestId("tutor-model-row-change"));
    expect(screen.getByRole("alert")).toHaveTextContent("ausgelastet");
    expect(screen.queryByTestId("tutor-settings-use-automatic")).toBeNull();
  });

  it("stands at the access when the key is rejected, without a pointless repeat", () => {
    settings({ ...LOADED, error: "abgelehnt", errorCode: "CREDENTIAL_INVALID", failedRequest: "answer" });
    expect(screen.getByTestId("tutor-access-row")).toContainElement(screen.getByRole("alert"));
    expect(screen.queryByTestId("tutor-settings-reload")).toBeNull();
  });

  it("loads the models again after a passing failure of the provider", () => {
    const loadModels = vi.fn();
    settings({ credential: "key", error: "nicht erreichbar", errorCode: "PROVIDER_UNAVAILABLE", failedRequest: "models", loadModels });
    expect(screen.getByTestId("tutor-access-row")).toContainElement(screen.getByRole("alert"));
    fireEvent.click(screen.getByRole("button", { name: "Erneut versuchen" }));
    expect(loadModels).toHaveBeenCalledOnce();
  });

  it("stands below the settings when none of them causes it", () => {
    settings({ ...LOADED, error: "Anfragelimit", errorCode: "RATE_LIMITED", failedRequest: "question" });
    expect(screen.getByTestId("tutor-settings-error-other")).toHaveTextContent("Anfragelimit");
  });
});
