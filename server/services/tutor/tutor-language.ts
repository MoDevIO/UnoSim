import { AsyncLocalStorage } from "node:async_hooks";
import { TUTOR_DEFAULT_LANGUAGE, type TutorLanguage } from "@shared/tutor-language";
import type { LLMProvider } from "./llm-provider";

/**
 * The learner's Tutor language for the request being served. The Tutor routes set it once per request, so the
 * service, the planner and the learning support read it without passing it through every call.
 */
const storage = new AsyncLocalStorage<TutorLanguage>();

export function withTutorLanguage<T>(language: TutorLanguage | undefined, operation: () => T): T {
  return storage.run(language ?? TUTOR_DEFAULT_LANGUAGE, operation);
}

export function currentTutorLanguage(): TutorLanguage {
  return storage.getStore() ?? TUTOR_DEFAULT_LANGUAGE;
}

/**
 * Appended to the system prompt for a language other than German: the instructions, the course content and
 * the earlier dialog stay German, only what the learner reads changes. Part of the prompt revision.
 */
export const TUTOR_LANGUAGE_GUIDANCE: Readonly<Record<Exclude<TutorLanguage, "de">, string>> = {
  en: "Sprache der Ausgabe: Schreibe alle Texte für die lernende Person (feedback, question, Erklärungen, Hinweise, Beschriftungen in Diagrammen) auf Englisch, auch wenn diese Anweisungen, die Kursinhalte und der bisherige Dialog deutsch sind. Code, Bezeichner und Zitate aus dem Sketch bleiben unverändert. Verwende die englischen C++-Fachbegriffe (declaration, definition, initialization, assignment).",
};

/** The system prompt for the current Tutor language. */
export function withLanguageGuidance(systemPrompt: string, language: TutorLanguage = currentTutorLanguage()): string {
  return language === "de" ? systemPrompt : `${systemPrompt} ${TUTOR_LANGUAGE_GUIDANCE[language]}`;
}

/** The provider every Tutor request uses: each generation carries the language guidance of its request. */
export function languageAwareProvider(provider: LLMProvider): LLMProvider {
  return {
    listModels: (...args) => provider.listModels(...args),
    generateLearningQuestion: (request, ...rest) =>
      provider.generateLearningQuestion({ ...request, systemPrompt: withLanguageGuidance(request.systemPrompt) }, ...rest),
    ...(provider.modelStatus ? { modelStatus: provider.modelStatus.bind(provider) } : {}),
  };
}

/** Texts the application itself shows the learner, as opposed to the model's wording. */
export interface TutorServerTexts {
  readonly returnToSketchPrefix: string;
  readonly offTopicFeedback: string;
  readonly offTopicRepeatedFeedback: string;
  readonly offTopicObservation: string;
  readonly offTopicRepeatedQuestion: string;
  readonly offTopicTopic: string;
  readonly referenceAccepted: string;
  readonly referenceContradicted: string;
  readonly hintPrefix: string;
  readonly expansionTitle: string;
  readonly expansionQuestion: (objective: string) => string;
}

const TEXTS: Readonly<Record<TutorLanguage, TutorServerTexts>> = {
  de: {
    returnToSketchPrefix: "Zurück zum Sketch: ",
    offTopicFeedback: "Danke für deine Antwort, sie führt aber vom Sketch weg. Bleiben wir kurz bei ihm.",
    offTopicRepeatedFeedback: "Das führt noch nicht zum Sketch. Lass uns klären, was du wirklich verstehen möchtest.",
    offTopicObservation: "Welche konkrete Beobachtung kannst du dort machen?",
    offTopicRepeatedQuestion: "Welche konkrete Stelle im Sketch möchtest du jetzt wirklich verstehen?",
    offTopicTopic: "Lernfokus",
    referenceAccepted: "Richtig, das ist die gesuchte Antwort.",
    referenceContradicted: "Das ist noch nicht der gesuchte Wert. Werte den Ausdruck Schritt für Schritt mit den Werten aus, die die Frage festlegt.",
    hintPrefix: "Hinweis: ",
    expansionTitle: "Eigene Erweiterung",
    expansionQuestion: (objective: string) =>
      `Welche kleine, direkt am aktuellen Sketch prüfbare Erweiterung würdest du als Nächstes selbst umsetzen, um dieses Lernziel zu bearbeiten: „${objective}“, und woran würdest du ihre Wirkung erkennen?`,
  },
  en: {
    returnToSketchPrefix: "Back to the sketch: ",
    offTopicFeedback: "Thanks for your answer, but it leads away from the sketch. Let's stay with it for a moment.",
    offTopicRepeatedFeedback: "That does not lead to the sketch yet. Let's find out what you really want to understand.",
    offTopicObservation: "What concrete observation can you make there?",
    offTopicRepeatedQuestion: "Which specific part of the sketch do you want to understand now?",
    offTopicTopic: "Learning focus",
    referenceAccepted: "Correct, that is the answer we were looking for.",
    referenceContradicted: "That is not the value we are looking for yet. Evaluate the expression step by step with the values the question sets.",
    hintPrefix: "Hint: ",
    expansionTitle: "Your own extension",
    expansionQuestion: (objective: string) =>
      `Which small extension, testable directly on the current sketch, would you implement next yourself to work on this learning objective: “${objective}”, and how would you recognize its effect?`,
  },
};

/** The application's own learner texts in the current Tutor language. */
export function tutorServerText(language: TutorLanguage = currentTutorLanguage()): TutorServerTexts {
  return TEXTS[language];
}

/**
 * The same text in every Tutor language. A question comes back from the browser as text; one the application
 * built in another language (the learner switched in between) must still be recognized.
 */
export function inEveryTutorLanguage<T>(pick: (texts: TutorServerTexts) => T): T[] {
  return Object.values(TEXTS).map((texts) => pick(texts));
}
