import { act, cleanup, fireEvent, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";
import { useTutor } from "@/hooks/use-tutor";
import { readTutorLanguage, writeTutorLanguage } from "@/lib/tutor-language";

/** The learner's Tutor language (Settings → Sprache / Language): German until switched, then every text and request. */

const SKETCH = "void setup() {} void loop() {}";
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

// Unmount before the language store changes: a mounted view would update outside act.
afterEach(() => {
  cleanup();
  writeTutorLanguage("de");
  localStorage.removeItem("unoTutorLanguage");
  vi.restoreAllMocks();
});

function mockServer(handlers: Record<string, () => Response>) {
  const bodies: { url: string; body: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    bodies.push({ url, body: init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {} });
    if (url === "/api/config") return json({ tutor: { provider: "kiconnect" } });
    const handler = handlers[url];
    if (!handler) throw new Error(`Unexpected request ${url}`);
    return handler();
  });
  return bodies;
}

function renderSettings() {
  const tutor = {
    capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "kiconnect" },
    credential: "key", setCredential: vi.fn(), clearCredential: vi.fn(), selectedModel: "auto", setSelectedModel: vi.fn(), lastUsedModel: null,
    configuredDifficulty: 30, effectiveDifficulty: 30, setConfiguredDifficulty: vi.fn(), availableModels: [], modelsLoading: false,
    error: null,
  };
  render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
}

async function askQuestion() {
  const hook = renderHook(() => useTutor());
  act(() => hook.result.current.setCredential("personal-key"));
  await act(async () => { await hook.result.current.generateQuestion(SKETCH); });
  return hook;
}

describe("Tutor language", () => {
  it("is German until the learner switches it in the settings, which then speak English at once", () => {
    renderSettings();
    const select = screen.getByRole("combobox", { name: "Sprache / Language" });
    expect(select).toHaveValue("de");
    expect(screen.getByRole("heading", { name: "Einstellungen" })).toBeInTheDocument();

    fireEvent.change(select, { target: { value: "en" } });

    expect(select).toHaveValue("en");
    expect(readTutorLanguage()).toBe("en");
    expect(localStorage.getItem("unoTutorLanguage")).toBe("en");
    expect(screen.getByRole("heading", { name: "Settings" })).toBeInTheDocument();
    expect(screen.getByTestId("tutor-transparency")).toHaveTextContent("The Tutor uses KI:connect.nrw with your personal API key.");
    // Each language is named in its own words.
    expect(screen.getByRole("option", { name: "Deutsch" })).toBeInTheDocument();
    expect(screen.getByRole("option", { name: "English" })).toBeInTheDocument();
  });

  it("sends the language only when it is not German", async () => {
    const bodies = mockServer({ "/api/tutor/question": () => json({ question: "Was macht setup()?", provider: "kiconnect", model: "m" }) });
    const questionBody = () => bodies.filter(({ url }) => url === "/api/tutor/question").at(-1)?.body;

    await askQuestion();
    expect(questionBody()).not.toHaveProperty("language");

    act(() => writeTutorLanguage("en"));
    await askQuestion();
    expect(questionBody()?.language).toBe("en");
  });

  it("words a failure in the language chosen when it occurred", async () => {
    mockServer({ "/api/tutor/question": () => json({ error: { code: "PROVIDER_TIMEOUT", message: "late" } }, 504) });
    act(() => writeTutorLanguage("en"));

    const { result } = await askQuestion();

    expect(result.current.error).toBe("The Tutor service took too long to answer.");
  });

  it("falls back to German for a stored value it does not know", () => {
    localStorage.setItem("unoTutorLanguage", "fr");
    expect(readTutorLanguage()).toBe("de");
  });
});
