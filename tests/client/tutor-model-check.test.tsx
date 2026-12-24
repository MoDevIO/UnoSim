import { act, cleanup, fireEvent, render, renderHook, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTutor } from "@/hooks/use-tutor";
import { TutorSettingsView } from "@/components/simulator/tutor-settings-view";

/** Checking a model with the learner's key and showing the shared result (ADR 0013). */

const MODELS = {
  models: ["approved-model", "other-model"],
  modelStatus: [
    { model: "approved-model", role: "approved", health: "healthy" },
    { model: "other-model", role: "other", health: "healthy" },
  ],
  automatic: { model: "approved-model", substitute: false },
};
const CHECKED_AT = Date.UTC(2026, 11, 23, 12);
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

/** A check answer the test writes line by line; it fails like a real one when the request is aborted. */
function openCheck() {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let signal: AbortSignal | undefined;
  const stream = new ReadableStream<Uint8Array>({ start: (created) => { controller = created; } });
  const write = (text: string) => act(async () => { controller.enqueue(new TextEncoder().encode(text)); });
  return {
    answer: (init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch { /* already closed */ } });
      return new Response(stream);
    },
    write,
    send: (event: object) => write(`${JSON.stringify(event)}\n`),
    end: () => act(async () => { controller.close(); }),
    aborted: () => signal?.aborted,
  };
}

async function tutorWith(checkAnswer: (init?: RequestInit) => Response) {
  const checks: unknown[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    if (url === "/api/config") return json({ tutor: { provider: "kiconnect" } });
    if (url === "/api/tutor/models") return json(MODELS);
    if (url !== "/api/tutor/model-check") throw new Error(`Unexpected request ${url}`);
    checks.push(JSON.parse(String(init?.body)));
    return checkAnswer(init);
  });
  const hook = renderHook(() => useTutor());
  act(() => hook.result.current.setCredential("personal-key"));
  await act(async () => { await hook.result.current.loadModels(); });
  act(() => hook.result.current.setSelectedModel("other-model"));
  return { ...hook, checks };
}

describe("useTutor model check (ADR 0013)", () => {
  it("reports the progress and keeps the result with the model", async () => {
    const check = openCheck();
    const { result, checks } = await tutorWith(check.answer);
    act(() => void result.current.modelCheck?.start("other-model"));

    await check.send({ type: "progress", done: 2, total: 7 });
    await waitFor(() => expect(result.current.modelCheck?.run).toEqual({ status: "running", model: "other-model", done: 2, total: 7 }));
    // One line in two chunks.
    const line = `${JSON.stringify({ type: "result", passed: true, checkedAt: CHECKED_AT })}\n`;
    await check.write(line.slice(0, 12));
    await check.write(line.slice(12));

    await waitFor(() => expect(result.current.modelCheck?.run).toBeNull());
    expect(result.current.modelStatus?.[1]).toEqual({ ...MODELS.modelStatus[1], check: { passed: true, checkedAt: CHECKED_AT } });
    expect(result.current.modelStatus?.[0]).toEqual(MODELS.modelStatus[0]);
    expect(checks).toEqual([{ credential: "personal-key", model: "other-model" }]);
  });

  it.each([
    ["a refusal before the start", () => json({ error: { code: "MODEL_CHECK_RUNNING", message: "x" } }, 409), "Dieses Modell wird gerade geprüft."],
    ["an error line", () => new Response(`${JSON.stringify({ type: "error", code: "RATE_LIMITED", message: "x" })}\n`), "Das Anfragelimit des Tutors ist erreicht."],
    ["a connection that ends early", () => new Response(`${JSON.stringify({ type: "progress", done: 1, total: 7 })}\n`), "Der Tutor-Dienst ist gerade nicht erreichbar."],
    ["an unreadable line", () => new Response("<html>\n"), "Die Tutor-Anfrage ist fehlgeschlagen."],
  ])("shows %s and stores no result", async (_name, answer, message) => {
    const { result } = await tutorWith(answer);
    await act(async () => { await result.current.modelCheck?.start("other-model"); });

    expect(result.current.modelCheck?.run).toMatchObject({ status: "failed", model: "other-model", message: expect.stringContaining(message) });
    expect(result.current.modelStatus).toEqual(MODELS.modelStatus);
    // The learning step keeps its own error state.
    expect(result.current.error).toBeNull();
  });

  it.each([
    ["the learner cancels", (tutor: ReturnType<typeof useTutor>) => tutor.modelCheck?.cancel()],
    ["the key changes", (tutor: ReturnType<typeof useTutor>) => tutor.setCredential("another-key")],
  ])("ends the request when %s", async (_name, stop) => {
    const check = openCheck();
    const { result } = await tutorWith(check.answer);
    act(() => void result.current.modelCheck?.start("other-model"));
    await check.send({ type: "progress", done: 2, total: 7 });

    await act(async () => { stop(result.current); });

    expect(check.aborted()).toBe(true);
    expect(result.current.modelCheck?.run).toBeNull();
  });

  it("runs one check at a time", async () => {
    const check = openCheck();
    const { result, checks } = await tutorWith(check.answer);
    act(() => void result.current.modelCheck?.start("other-model"));
    await act(async () => { await result.current.modelCheck?.start("approved-model"); });

    expect(checks).toHaveLength(1);
    expect(result.current.modelCheck?.run).toMatchObject({ status: "running", model: "other-model" });
  });
});

describe("Tutor settings: model check (ADR 0013)", () => {
  const modelCheck = { run: null, start: vi.fn(), cancel: vi.fn() };
  function settings(overrides: Record<string, unknown> = {}) {
    const tutor = {
      capabilities: { canUseTutor: true, canConfigureTutor: true }, config: { provider: "kiconnect" },
      credential: "key", setCredential: vi.fn(), clearCredential: vi.fn(), selectedModel: "other-model", setSelectedModel: vi.fn(), lastUsedModel: null,
      configuredDifficulty: 30, effectiveDifficulty: 30, setConfiguredDifficulty: vi.fn(), availableModels: MODELS.models, modelsLoading: false,
      modelStatus: MODELS.modelStatus, automaticPreview: MODELS.automatic, error: null, modelCheck,
      ...overrides,
    };
    render(<TutorSettingsView tutor={tutor as never} onApply={vi.fn()} />);
    // The model choice opens from the overview (LearningQuestions 10.8).
    fireEvent.click(screen.getByTestId("tutor-model-row-change"));
  }
  const statusWith = (check: object) => [MODELS.modelStatus[0], { ...MODELS.modelStatus[1], check: { checkedAt: CHECKED_AT, ...check } }];

  it("names the number of requests and the quota before the start", () => {
    settings();
    const button = screen.getByTestId("tutor-model-check-start");

    expect(button).toHaveTextContent("Modell prüfen");
    expect(button).toHaveAccessibleDescription(/bis zu 11 Tutor-Anfragen mit deinem Key und verbraucht dein Kontingent/);
    fireEvent.click(button);
    expect(modelCheck.start).toHaveBeenCalledWith("other-model");
  });

  it("offers no check for Automatic", () => {
    settings({ selectedModel: "auto" });
    expect(screen.queryByTestId("tutor-model-check")).not.toBeInTheDocument();
  });

  it("offers no check for a model that is already checked for subject accuracy", () => {
    settings({ selectedModel: "approved-model" });
    expect(screen.queryByTestId("tutor-model-check")).not.toBeInTheDocument();
  });

  it("shows the progress and cancels", () => {
    settings({ modelCheck: { ...modelCheck, run: { status: "running", model: "other-model", done: 3, total: 7 } } });

    expect(screen.getByTestId("tutor-model-check-progress")).toHaveTextContent("Prüfung von other-model läuft: 3 von 7 Anfragen");
    expect(screen.queryByTestId("tutor-model-check-start")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("tutor-model-check-cancel"));
    expect(modelCheck.cancel).toHaveBeenCalledOnce();
  });

  it.each([
    [{ passed: true }, "Grundprüfung bestanden am 23.12.2026. Das ist keine fachliche Freigabe.", "other-model – Grundprüfung bestanden"],
    [{ passed: false, reason: "technical" }, "liefert keine verwertbaren Antworten", "other-model – Grundprüfung nicht bestanden"],
    [{ passed: false, reason: "subject" }, "bewertet Antworten falsch", "other-model – Grundprüfung nicht bestanden"],
  ])("shows the shared result %j", (check, text, option) => {
    settings({ modelStatus: statusWith(check) });

    expect(screen.getByTestId("tutor-model-check-result")).toHaveTextContent(text);
    expect(screen.getByRole("option", { name: option })).toBeInTheDocument();
    expect(screen.getByTestId("tutor-model-check-start")).toHaveTextContent("Modell erneut prüfen");
  });

  it("shows a failed run only at the model it belongs to", () => {
    const run = { status: "failed", model: "approved-model", message: "Limit erreicht" };
    settings({ modelCheck: { ...modelCheck, run } });
    expect(screen.queryByTestId("tutor-model-check-error")).not.toBeInTheDocument();
    cleanup();
    settings({ selectedModel: "approved-model", modelCheck: { ...modelCheck, run } });
    expect(screen.getByRole("alert")).toHaveTextContent("Limit erreicht");
  });
});
