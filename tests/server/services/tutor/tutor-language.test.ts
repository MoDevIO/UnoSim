import { describe, expect, it } from "vitest";
import { resolveTurnQuestion } from "../../../../server/services/tutor/curriculum/learning-planner";
import { IT064_PREDICTION_QUESTION, IT064_REFERENCE } from "../../../../server/services/tutor/evaluation/learning-support-fixtures";
import { applyReferenceGrade } from "../../../../server/services/tutor/learning-support";
import {
  currentTutorLanguage, TUTOR_LANGUAGE_GUIDANCE, tutorServerText, withLanguageGuidance, withTutorLanguage,
} from "../../../../server/services/tutor/tutor-language";

describe("Tutor language", () => {
  it("is German outside a request and the request's language inside it", async () => {
    expect(currentTutorLanguage()).toBe("de");
    expect(withTutorLanguage(undefined, currentTutorLanguage)).toBe("de");
    // Stays across awaits, as a route handler continues after the provider answered.
    await expect(withTutorLanguage("en", async () => {
      await Promise.resolve();
      return currentTutorLanguage();
    })).resolves.toBe("en");
  });

  it("adds the language guidance only for English", () => {
    expect(withLanguageGuidance("System.", "de")).toBe("System.");
    expect(withLanguageGuidance("System.", "en")).toBe(`System. ${TUTOR_LANGUAGE_GUIDANCE.en}`);
  });

  it("words the reference grade in the learner's language", () => {
    const rated = { responseStyle: "normal" as const, question: IT064_PREDICTION_QUESTION, feedback: "Falsch, 0.", answerRating: 2 as const };

    expect(withTutorLanguage("en", () => applyReferenceGrade(rated, "1", IT064_REFERENCE)))
      .toMatchObject({ answerRating: 5, feedback: tutorServerText("en").referenceAccepted });
    expect(withTutorLanguage("en", () => applyReferenceGrade({ ...rated, answerRating: 5 }, "0", IT064_REFERENCE)).feedback)
      .toBe(tutorServerText("en").referenceContradicted);
  });

  it("recognizes a question asked again after an off-topic answer in either language", () => {
    const topic = { questions: [{ id: "q1", text: "Was macht setup()?" }] } as never;

    for (const prefix of ["Zurück zum Sketch: ", "Back to the sketch: "]) {
      expect(resolveTurnQuestion(topic, { question: `${prefix}Was macht setup()?` })?.id).toBe("q1");
    }
  });
});
