import { describe, expect, it, vi } from "vitest";
import { TutorService } from "../../../../server/services/tutor/tutor-service";
import type { LLMProvider, ProviderModelStatus } from "../../../../server/services/tutor/llm-provider";
import { languageAwareProvider } from "../../../../server/services/tutor/tutor-language";

const sketch = `
void setup() {
  pinMode(13, OUTPUT);
}
void loop() {
  digitalWrite(13, HIGH);
}
`;

function providerAnswering(result: { readonly question: string; readonly responseStyle: "normal"; readonly answerRating?: 1 | 2 | 3 }, substitute?: true): LLMProvider {
  return {
    listModels: vi.fn().mockResolvedValue(["vendor-small"]),
    generateLearningQuestion: vi.fn().mockResolvedValue({ model: "vendor-small", result, ...(substitute ? { substitute } : {}) }),
  };
}

describe("TutorService model status and substitute marker (ADR 0012, P4)", () => {
  it("passes the substitute marker of the provider on to a question", async () => {
    const provider = providerAnswering({ question: "Was bewirkt digitalWrite(13, HIGH)?", responseStyle: "normal" }, true);

    const response = await new TutorService(provider).generateQuestion(sketch, "key", undefined, 30);

    expect(response).toMatchObject({ model: "vendor-small", modelSubstitute: true });
  });

  it("passes the substitute marker on to an answer, and leaves it out without one", async () => {
    const answerResult = { question: "Was passiert danach mit Pin 13?", responseStyle: "normal" as const, answerRating: 2 as const };
    const substitute = await new TutorService(providerAnswering(answerResult, true))
      .generateDialogResponse(sketch, [], "Was bewirkt digitalWrite(13, HIGH)?", "Pin 13 wird auf HIGH gesetzt.", "key", undefined, 30);
    const regular = await new TutorService(providerAnswering(answerResult))
      .generateDialogResponse(sketch, [], "Was bewirkt digitalWrite(13, HIGH)?", "Pin 13 wird auf HIGH gesetzt.", "key", undefined, 30);

    expect(substitute.modelSubstitute).toBe(true);
    expect(regular).not.toHaveProperty("modelSubstitute");
  });

  it("returns the provider's model status for the listed models", async () => {
    const status: ProviderModelStatus = {
      models: [{ model: "vendor-small", role: "fallback", health: "healthy" }],
      automatic: { model: "vendor-small", substitute: true },
    };
    const provider: LLMProvider = { ...providerAnswering({ question: "Frage?", responseStyle: "normal" }), modelStatus: vi.fn().mockReturnValue(status) };

    await expect(new TutorService(provider).getModelStatus("key")).resolves.toEqual(status);
    expect(provider.modelStatus).toHaveBeenCalledWith(["vendor-small"], "key");
  });

  it("keeps the model status of a provider behind the language guidance, and adds none", () => {
    const status: ProviderModelStatus = { models: [], automatic: { model: null, substitute: false } };
    const withCatalog = languageAwareProvider({ ...providerAnswering({ question: "Frage?", responseStyle: "normal" }), modelStatus: vi.fn().mockReturnValue(status) });

    expect(withCatalog.modelStatus?.(["vendor-small"], "key")).toBe(status);
    expect(languageAwareProvider(providerAnswering({ question: "Frage?", responseStyle: "normal" }))).not.toHaveProperty("modelStatus");
  });

  it("returns no model status for a provider without a model catalog", async () => {
    const provider = providerAnswering({ question: "Frage?", responseStyle: "normal" });

    await expect(new TutorService(provider).getModelStatus("key")).resolves.toBeUndefined();
    expect(provider.listModels).not.toHaveBeenCalled();
  });
});
