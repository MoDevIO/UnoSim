import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useTutor } from "@/hooks/use-tutor";

/** A check result changes what `Automatic` would use, so the settings ask the server again (ADR 0013). */

const MODEL = "checked-model";
const json = (body: unknown) => new Response(JSON.stringify(body));

afterEach(() => {
  vi.restoreAllMocks();
});

function listWith(automatic: string | null) {
  const role = automatic === MODEL ? "checked" : "other";
  return { models: [MODEL, "approved-model"], modelStatus: [{ model: MODEL, role, health: "healthy" }], automatic: { model: automatic, substitute: automatic === MODEL } };
}

async function checkModel(before: string | null, after: string | null, passed: boolean) {
  const lists = [listWith(before), listWith(after)];
  let loads = 0;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url === "/api/config") return json({ tutor: { provider: "kiconnect" } });
    if (url === "/api/tutor/models") return json(lists[Math.min(loads++, 1)]);
    if (url === "/api/tutor/model-check") return new Response(`${JSON.stringify({ type: "result", passed, checkedAt: 1 })}\n`);
    throw new Error(`Unexpected request ${url}`);
  });
  const { result } = renderHook(() => useTutor());
  act(() => result.current.setCredential("personal-key"));
  await act(async () => { await result.current.loadModels(); });
  act(() => result.current.setSelectedModel(MODEL));
  await act(async () => { await result.current.modelCheck?.start(MODEL); });
  await waitFor(() => expect(result.current.modelsLoading).toBe(false));
  return { tutor: result.current, loads: () => loads };
}

describe("useTutor after a model check (ADR 0013)", () => {
  it("shows the first model Automatic gets", async () => {
    const { tutor, loads } = await checkModel(null, MODEL, true);
    expect(loads()).toBe(2);
    expect(tutor.automaticPreview).toEqual({ model: MODEL, substitute: true });
    expect(tutor.selectedModel).toBe(MODEL);
  });

  it("shows that Automatic lost its model", async () => {
    const { tutor, loads } = await checkModel(MODEL, null, false);
    expect(loads()).toBe(2);
    expect(tutor.automaticPreview).toEqual({ model: null, substitute: false });
  });

  it.each([["passed", true], ["failed", false]])("keeps the list when a %s check does not concern Automatic", async (_name, passed) => {
    const { tutor, loads } = await checkModel("approved-model", "approved-model", passed);
    expect(loads()).toBe(1);
    expect(tutor.automaticPreview).toEqual({ model: "approved-model", substitute: false });
  });
});
