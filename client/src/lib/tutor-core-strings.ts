import type { TutorLanguage } from "@shared/tutor-language";
import { readTutorLanguage, useTutorLanguage } from "./tutor-language";

/**
 * The Tutor texts the page needs before the Tutor column opens: its header, menu, status and failure messages.
 * Everything else is in `tutor-strings.ts`, which loads with the Tutor column.
 */
export interface TutorCoreStrings {
  readonly panel: {
    readonly moreActions: string;
    readonly settings: string;
    readonly newRound: string;
    readonly newRoundDescription: string;
    readonly history: string;
    readonly lastUsedModel: (model: string) => string;
    /** The debug header's mark of a substitute model (ADR 0012, E1). */
    readonly substituteModel: string;
    readonly serverRequired: string;
  };
  readonly status: {
    readonly generating: string;
    readonly waiting: string;
    readonly evaluating: string;
    readonly error: string;
    readonly ready: string;
    readonly notSetUp: string;
  };
  readonly errors: Readonly<Record<string, string>> & { readonly generic: string; readonly invalidResponse: string; readonly invalidModelList: string };
}

const DE: TutorCoreStrings = {
  panel: {
    moreActions: "Weitere Tutor-Aktionen",
    settings: "Einstellungen",
    newRound: "Neue Lernrunde starten",
    newRoundDescription: "Beendet die aktuelle Frage, setzt Verlauf und Lernstand zurück und führt zum Start; der gewählte Aspekt bleibt.",
    history: "Verlauf",
    lastUsedModel: (model) => `Zuletzt verwendetes Modell: ${model}`,
    substituteModel: " (Ersatzmodell)",
    serverRequired: "Serververbindung erforderlich",
  },
  status: {
    generating: "Tutor erstellt eine Frage",
    waiting: "Tutor wartet auf deine Antwort",
    evaluating: "Tutor bearbeitet deine Anfrage",
    error: "Tutor-Fehler",
    ready: "Tutor bereit",
    notSetUp: "Tutor nicht eingerichtet",
  },
  errors: {
    CREDENTIAL_REQUIRED: "Trage zuerst deinen persönlichen Tutor-API-Key ein.",
    CREDENTIAL_INVALID: "Der Tutor-Zugang wurde abgelehnt.",
    CREDIT_EXHAUSTED: "Das Konto zu deinem API-Key hat kein Guthaben. Lade es beim Anbieter auf oder trage einen anderen Key ein.",
    PROVIDER_UNAVAILABLE: "Der Tutor-Dienst ist gerade nicht erreichbar.",
    PROVIDER_TIMEOUT: "Der Tutor-Dienst hat zu lange nicht geantwortet.",
    RATE_LIMITED: "Das Anfragelimit des Tutors ist erreicht. Es gilt auf diesem UnoSim-Server, nicht beim Anbieter. Bitte versuche es später erneut.",
    PROVIDER_RATE_LIMITED: "Der Anbieter nimmt gerade keine weiteren Anfragen an: Das Modell ist ausgelastet oder dein Kontingent dort ist erreicht. Versuche es später erneut oder nimm ein anderes Modell.",
    MODEL_UNAVAILABLE: "Das gewählte Tutor-Modell ist nicht verfügbar.",
    AUTO_MODEL_UNAVAILABLE: "Für „Automatisch“ ist kein freigegebenes Modell verfügbar. Wähle in den Einstellungen unter „Modell“ ein Modell.",
    MODEL_REQUEST_REJECTED: "Das gewählte Modell hat die Anfrage abgelehnt. Wähle in den Einstellungen unter „Modell“ ein anderes Modell.",
    MODEL_CHECK_RUNNING: "Dieses Modell wird gerade geprüft. Öffne die Einstellungen in ein paar Minuten erneut, um das Ergebnis zu sehen.",
    INVALID_PROVIDER_RESPONSE: "Der Tutor-Dienst hat eine ungültige Antwort geliefert.",
    INVALID_REQUEST: "Die Tutor-Anfrage ist ungültig.",
    COURSE_CONTENT_STALE: "Die Kursinhalte wurden aktualisiert. Lade das Beispiel über das Menü „Examples“ neu, um weiterzumachen.",
    SUPPORT_LOCKED: "Diese Hilfe ist für die Frage noch nicht freigeschaltet.",
    SUPPORT_CONFLICT: "Die Frage hat sich inzwischen geändert. Mach mit der aktuellen Frage weiter.",
    SUPPORT_SESSION_INVALID: "Die Lernsitzung ist abgelaufen oder die Kursinhalte sind wieder verfügbar. Starte eine neue Lernrunde.",
    NO_CODE: "Öffne zuerst einen Sketch mit Quellcode.",
    NO_QUESTION: "Starte zuerst eine Lernfrage.",
    NO_ANSWER: "Schreibe zuerst eine Antwort.",
    generic: "Die Tutor-Anfrage ist fehlgeschlagen.",
    invalidResponse: "Der Tutor-Dienst hat eine ungültige Antwort geliefert.",
    invalidModelList: "Der Tutor-Dienst hat eine ungültige Modellliste geliefert.",
  },
};

const EN: TutorCoreStrings = {
  panel: {
    moreActions: "More Tutor actions",
    settings: "Settings",
    newRound: "Start new learning round",
    newRoundDescription: "Ends the current question, resets history and learning progress and returns to the start; the chosen aspect stays.",
    history: "History",
    lastUsedModel: (model) => `Last used model: ${model}`,
    substituteModel: " (substitute model)",
    serverRequired: "Server connection required",
  },
  status: {
    generating: "Tutor is writing a question",
    waiting: "Tutor is waiting for your answer",
    evaluating: "Tutor is working on your request",
    error: "Tutor error",
    ready: "Tutor ready",
    notSetUp: "Tutor not set up",
  },
  errors: {
    CREDENTIAL_REQUIRED: "Enter your personal Tutor API key first.",
    CREDENTIAL_INVALID: "The Tutor access was rejected.",
    CREDIT_EXHAUSTED: "The account of your API key has no credit. Top it up with the provider or enter another key.",
    PROVIDER_UNAVAILABLE: "The Tutor service cannot be reached right now.",
    PROVIDER_TIMEOUT: "The Tutor service took too long to answer.",
    RATE_LIMITED: "The Tutor's request limit is reached. It applies on this UnoSim server, not at the provider. Please try again later.",
    PROVIDER_RATE_LIMITED: "The provider accepts no more requests right now: the model is busy or your quota there is used up. Try again later or use another model.",
    MODEL_UNAVAILABLE: "The chosen Tutor model is not available.",
    AUTO_MODEL_UNAVAILABLE: "No approved model is available for “Automatic”. Choose a model under “Model” in the settings.",
    MODEL_REQUEST_REJECTED: "The chosen model rejected the request. Choose another model under “Model” in the settings.",
    MODEL_CHECK_RUNNING: "This model is being checked right now. Reopen the settings in a few minutes to see the result.",
    INVALID_PROVIDER_RESPONSE: "The Tutor service returned an invalid answer.",
    INVALID_REQUEST: "The Tutor request is invalid.",
    COURSE_CONTENT_STALE: "The course content was updated. Reload the example from the “Examples” menu to continue.",
    SUPPORT_LOCKED: "This help is not unlocked for the question yet.",
    SUPPORT_CONFLICT: "The question has changed in the meantime. Continue with the current question.",
    SUPPORT_SESSION_INVALID: "The learning session expired or the course content is available again. Start a new learning round.",
    NO_CODE: "Open a sketch with source code first.",
    NO_QUESTION: "Start a learning question first.",
    NO_ANSWER: "Write an answer first.",
    generic: "The Tutor request failed.",
    invalidResponse: "The Tutor service returned an invalid answer.",
    invalidModelList: "The Tutor service returned an invalid model list.",
  },
};

export const TUTOR_CORE_STRINGS: Readonly<Record<TutorLanguage, TutorCoreStrings>> = { de: DE, en: EN };

/** The core Tutor texts of a language; without one, of the language chosen right now (for code outside React). */
export function tutorCoreStrings(language: TutorLanguage = readTutorLanguage()): TutorCoreStrings {
  return TUTOR_CORE_STRINGS[language];
}

/** The learner's message for a failure code, in the Tutor language chosen when it occurred. */
export function tutorErrorMessage(code: string | undefined): string {
  const errors = tutorCoreStrings().errors;
  // Only an own text counts: a code like "toString" finds the prototype's function, not a message.
  const known: unknown = code ? (errors as Readonly<Record<string, unknown>>)[code] : undefined;
  return typeof known === "string" ? known : errors.generic;
}

/** The core Tutor texts, re-rendering when the learner switches the language. */
export function useTutorCoreStrings(): TutorCoreStrings {
  return TUTOR_CORE_STRINGS[useTutorLanguage()];
}
