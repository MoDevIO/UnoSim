import type { TutorLanguage } from "@shared/tutor-language";
import { TUTOR_CORE_STRINGS, type TutorCoreStrings } from "./tutor-core-strings";
import { useTutorLanguage } from "./tutor-language";
import type { TutorModelRecommendation } from "@shared/tutor";

type Count = (count: number) => string;

/**
 * The texts of the Tutor column in each Tutor language, loaded with it; the core texts the page needs earlier
 * are in `tutor-core-strings.ts`. The rest of UnoSim is English; only the Tutor follows the learner's choice
 * (Settings → language). Texts that the model or the course content words are not here.
 */
interface TutorStepStrings {
  readonly pending: { readonly question: string; readonly answer: string; readonly support: string };
  readonly wayOut: { readonly retry: string; readonly model: string; readonly access: string; readonly "new-round": string };
  /** Repeats a request that failed with a manually chosen model, now with `Automatic` (LearningQuestions 10.7). */
  readonly retryWithAutomatic: string;
  readonly sendCurrent: { readonly question: string; readonly answer: string; readonly support: string };
  readonly start: {
    readonly intro: string;
    readonly setUp: string;
    readonly completed: string;
    readonly startQuestion: string;
    readonly transparency: (provider: string) => string;
    /** Added for a provider that passes requests on (ADR 0013). */
    readonly broker: (provider: string) => string;
  };
  readonly aspects: {
    readonly label: string;
    readonly automatic: string;
    readonly noneInCourse: string;
    readonly noneInSketch: string;
    readonly teacherFirst: string;
    readonly lookupFailed: string;
    readonly levels: Readonly<Record<string, string>>;
    readonly subject: (topic: string, level: string, levelName: string) => string;
  };
  readonly question: {
    readonly current: string;
    readonly answered: string;
    readonly answeredSubject: (subject: string) => string;
    readonly reflective: string;
    readonly previous: string;
    readonly question: string;
    readonly continue: string;
    readonly graphicRenderFailed: string;
  };
  readonly composer: {
    readonly placeholder: string;
    readonly label: string;
    readonly help: string;
    readonly send: string;
    readonly unlocked: (actions: readonly string[]) => string;
  };
  readonly entry: {
    readonly ratingLabel: (rating: number) => string;
    readonly feedback: string;
    readonly reflectiveFeedback: string;
    readonly yourAnswer: string;
    readonly yourQuestion: string;
    readonly assisted: string;
    readonly referenceUsed: string;
    readonly assumptions: string;
    readonly referenceNotApplicable: string;
    readonly referenceMissing: string;
    readonly skippedPrevious: string;
    readonly skipped: string;
    readonly clarification: string;
    readonly hint: string;
  };
  readonly focus: {
    readonly free: string;
    readonly active: (understood: number, total: number) => string;
    readonly paused: string;
    readonly done: string;
    readonly exhausted: (understood: number, total: number, open: string) => string;
  };
  readonly historyView: {
    readonly back: string;
    readonly title: string;
    readonly average: (average: string, count: number) => string;
    readonly empty: string;
    readonly locale: string;
  };
  readonly help: {
    readonly clarify: string;
    readonly hint: string;
    readonly skip: string;
    readonly reveal: string;
    readonly rulesSummary: string;
    readonly rulesIntro: string;
    readonly referenceNone: string;
    readonly referenceAfter: (attempts: number, left: number) => string;
    readonly referenceUnlocked: string;
    readonly skipUnlocked: string;
    readonly skipAfter: (clarifications: number, left: number) => string;
    readonly soFar: (answers: number, clarifications: number, referenceShown: boolean) => string;
  };
  readonly settings: {
    readonly back: string;
    readonly backToQuestion: string;
    readonly title: string;
    /** Opens the subview behind a row of the overview; the accessible name adds which one. */
    readonly change: string;
    readonly useAutomatic: string;
    readonly changeAccess: string;
    readonly changeModel: string;
    readonly access: string;
    readonly keyEntered: string;
    readonly checkingKey: string;
    readonly loadingModels: string;
    /** The accessible name of the question mark that shows the explanation of a setting. */
    readonly explain: (setting: string) => string;
    /** The disclosure with what learners must be able to look up at any time (LearningQuestions 10.9). */
    readonly notes: string;
    readonly language: string;
    /** The provider choice (ADR 0013); shown when there is one besides KI:connect. */
    readonly provider: {
      readonly label: string;
      readonly responsibility: string;
      readonly subscription: string;
      readonly terms: (provider: string) => string;
    };
    readonly apiKey: string;
    readonly clearKey: string;
    readonly keyNote: string;
    readonly model: string;
    readonly modelSearch: string;
    readonly modelMatches: (matches: number, total: number) => string;
    /** The recommendations above a long model list (ADR 0014). */
    readonly modelChoice: string;
    readonly automaticRecommended: string;
    readonly automaticUses: (model: string) => string;
    readonly automaticNone: string;
    readonly evidence: Readonly<Record<TutorModelRecommendation["evidence"] | "unchecked" | "failed", string>>;
    readonly modelHints: Readonly<Record<NonNullable<TutorModelRecommendation["hint"]>, string>>;
    readonly chosenFromList: string;
    readonly notCompared: string;
    readonly noRecommendation: string;
    readonly otherModel: (total: number, free: number) => string;
    readonly freeModels: string;
    /** The estimated cost of 100 Tutor requests, where the provider names prices. */
    readonly modelCost: {
      readonly about: (amount: string) => string;
      readonly below: (amount: string) => string;
      readonly free: string;
      readonly note: string;
    };
    readonly automatic: string;
    readonly lastAnswerFrom: (model: string) => string;
    readonly chosenByAutomatic: string;
    /** The `Automatic` option naming the model it would ask next (ADR 0012). */
    readonly automaticWith: (model: string) => string;
    /** Option suffixes: a curated substitute model, and a model paused after failures. */
    readonly substituteSuffix: string;
    readonly pausedSuffix: string;
    /** Added to the last answer's model when it was a substitute (ADR 0012, E1). */
    readonly substituteAnswer: string;
    readonly automaticSubstituteNote: string;
    /** The check of the chosen model with the learner's key and its shared result (ADR 0013). */
    readonly modelCheck: {
      readonly start: string;
      readonly again: string;
      readonly cancel: string;
      readonly note: (requests: number) => string;
      readonly running: (model: string, done: number, total: number) => string;
      readonly passed: (date: string) => string;
      readonly failedTechnical: (date: string) => string;
      readonly failedSubject: (date: string) => string;
      readonly passedSuffix: string;
      readonly failedSuffix: string;
    };
    readonly difficulty: string;
    readonly difficultyHelp: string;
    readonly effectiveDifficulty: (difficulty: number) => string;
    readonly aspectPlanning: string;
    readonly aspectPlanningHelp: string;
  };
  readonly uml: {
    readonly diagrams: Readonly<Record<"activity" | "class" | "sequence", string>>;
    readonly zoomedViewport: string;
    readonly viewport: string;
    readonly keyboardHelp: string;
    readonly zoom: string;
    readonly dialogTitle: string;
    /** Words the diagram renderer adds itself: the accessible name and the start and end nodes. */
    readonly diagramLabel: string;
    readonly startNode: string;
    readonly endNode: string;
  };
}

const plural = (one: string, other: string): Count => (count) => (count === 1 ? one : other);
const deAnswers = plural("Antwort", "Antworten");
const deClarifications = plural("Erklärung", "Erklärungen");
const enAnswers = plural("answer", "answers");
const enClarifications = plural("explanation", "explanations");

const DE: TutorStepStrings = {
  pending: {
    question: "Tutor erstellt eine Frage …",
    answer: "Tutor prüft deine Eingabe …",
    support: "Tutor bereitet die Hilfe vor …",
  },
  wayOut: { retry: "Erneut versuchen", model: "Modell wählen", access: "Zugang prüfen", "new-round": "Neue Lernrunde starten" },
  retryWithAutomatic: "Mit „Automatisch“ erneut versuchen",
  sendCurrent: {
    question: "Dein Code hat sich seit dem Fehler geändert. „Frage starten“ fragt zum aktuellen Code.",
    answer: "Code oder Antwort haben sich seit dem Fehler geändert. „Senden“ schickt die aktuelle Fassung.",
    support: "Dein Code hat sich seit dem Fehler geändert. Die Hilfe fragt dann zum aktuellen Code.",
  },
  start: {
    intro: "Der Tutor stellt dir Fragen zu deinem Sketch und gibt dir Rückmeldung zu deinen Antworten.",
    setUp: "Tutor einrichten",
    completed: "Es ist keine weitere Frage offen. Mit einer neuen Lernrunde geht es weiter.",
    startQuestion: "Frage starten",
    transparency: (provider) =>
      `Der Tutor nutzt ${provider} mit deinem persönlichen API-Key. Für Fragen, Rückmeldungen und Hilfen wird dein aktueller Sketch an ${provider} übertragen.`,
    broker: (provider) => `${provider} gibt ihn an den Betreiber des gewählten Modells weiter.`,
  },
  aspects: {
    label: "Vertiefen",
    automatic: "Automatik",
    noneInCourse: "Für diesen Sketch gibt es keine Aspekte in den Kursinhalten.",
    noneInSketch: "Im Sketch ist noch kein Aspekt erkennbar.",
    teacherFirst: "Erst die Fragen der Lehrkraft, danach kannst du einen Aspekt wählen.",
    lookupFailed: "Die Aspekte des Sketches lassen sich gerade nicht ermitteln.",
    levels: { "level-1": "Erkennen", "level-2": "Erklären", "level-3": "Vorhersagen", "level-4": "Verändern" },
    subject: (topic, level, levelName) => `${topic} · Stufe ${level} von 4: ${levelName}`,
  },
  question: {
    current: "Aktuelle Frage",
    answered: "Beantwortete Frage",
    answeredSubject: (subject) => `Beantwortet · ${subject}`,
    reflective: "Nachdenkliche Frage",
    previous: "Vorige Frage",
    question: "Frage",
    continue: "Weiter zur nächsten Frage",
    graphicRenderFailed: "Grafik konnte nicht dargestellt werden.",
  },
  composer: {
    placeholder: "Antwort oder Rückfrage …",
    label: "Deine Antwort oder Rückfrage",
    help: "Hilfe zur aktuellen Frage",
    send: "Senden",
    unlocked: (actions) => `Neu in der Hilfe zur aktuellen Frage: ${actions.map((action) => "„" + action + "“").join(" und ")}. Du entscheidest selbst, ob du es nutzt.`,
  },
  entry: {
    ratingLabel: (rating) => `Verständnisbewertung ${rating} von 5`,
    feedback: "Rückmeldung",
    reflectiveFeedback: "Nachdenkliche Rückmeldung",
    yourAnswer: "Deine Antwort",
    yourQuestion: "Deine Rückfrage",
    assisted: "nach der Musterantwort, unbewertet",
    referenceUsed: "Musterantwort · als Lösungshilfe genutzt",
    assumptions: "Annahmen",
    referenceNotApplicable: "Die geprüfte Musterantwort passt nicht mehr zum aktuellen Code, deshalb wird keine angezeigt.",
    referenceMissing: "Für diese Frage liegt keine geprüfte Musterantwort vor, deshalb wird keine angezeigt.",
    skippedPrevious: "Vorige Frage übersprungen, unbewertet: ",
    skipped: "Frage übersprungen, unbewertet: ",
    clarification: "Erklärung der Frage · unbewertet",
    hint: "Hinweis · unbewertet",
  },
  focus: {
    free: "Freier Tutor: Die Fragen beziehen sich auf deinen aktuellen Sketch.",
    active: (understood, total) => `Fokus der Lehrkraft: ${understood} von ${total} Bereichen verstanden`,
    paused: "Fokus der Lehrkraft pausiert",
    done: "Fokus der Lehrkraft abgeschlossen",
    exhausted: (understood, total, open) => `Fragen der Lehrkraft ausgeschöpft: ${understood} von ${total} Bereichen verstanden. Offen: ${open}`,
  },
  historyView: {
    back: "Zurück zur Frage",
    title: "Verlauf",
    average: (average, count) => `Durchschnitt der Verständnisbewertung: ${average} von 5 aus ${count} ${count === 1 ? "bewerteten Antwort" : "bewerteten Antworten"}`,
    empty: "Noch keine früheren Schritte.",
    locale: "de-DE",
  },
  help: {
    clarify: "Frage erklären",
    hint: "Hinweis geben",
    skip: "Frage überspringen",
    reveal: "Musterantwort ansehen",
    rulesSummary: "Wann gibt es weitere Hilfen?",
    rulesIntro: "Erklärungen und Hinweise werden nicht bewertet. Du kannst jederzeit weiter selbst antworten.",
    referenceNone: "Musterantwort: Für diese Frage und deinen aktuellen Code liegt keine geprüfte Musterantwort vor, auch nicht nach weiteren Antworten.",
    referenceAfter: (attempts, left) => `Musterantwort: nach ${attempts} eigenen Antworten auf diese Frage (noch ${left}). Eine richtige Antwort wird sofort anerkannt.`,
    referenceUnlocked: "Musterantwort: freigeschaltet. Sie erscheint nur auf deinen Wunsch und gilt als Lösungshilfe.",
    skipUnlocked: "Überspringen: freigeschaltet. Die Frage wird dann nicht bewertet.",
    skipAfter: (clarifications, left) => `Überspringen: nach ${clarifications} Erklärungen der Frage (noch ${left}). Hinweise zählen nicht dazu.`,
    soFar: (answers, clarifications, referenceShown) =>
      `Bisher: ${answers} eigene ${deAnswers(answers)}, ${clarifications} ${deClarifications(clarifications)} der Frage${referenceShown ? ", Musterantwort angesehen" : ""}.`,
  },
  settings: {
    back: "Zurück",
    backToQuestion: "Zurück zur Frage",
    title: "Einstellungen",
    change: "Ändern",
    useAutomatic: "Automatisch verwenden",
    changeAccess: "Zugang ändern",
    changeModel: "Modell ändern",
    access: "Zugang",
    keyEntered: "Key eingegeben",
    checkingKey: "Der Key wird geprüft …",
    loadingModels: "Modelle werden geladen …",
    explain: (setting) => `Erklärung zu „${setting}“`,
    notes: "Datenschutz, Kosten und Bedingungen",
    language: "Sprache / Language",
    provider: {
      label: "Anbieter",
      responsibility: "Du wählst Anbieter und Modell selbst und bist für Kosten und die Einhaltung der Bedingungen verantwortlich. Wie gut der Tutor fragt und bewertet, hängt vom Modell ab.",
      subscription: "Ein Chat-Abo enthält meist keinen API-Zugang.",
      terms: (provider) => `Bedingungen von ${provider}`,
    },
    apiKey: "API-Key",
    clearKey: "Key löschen",
    keyNote: "Der Key bleibt nur in diesem Browser-Tab und wird nicht gespeichert.",
    model: "Modell",
    modelSearch: "Modelle durchsuchen",
    modelMatches: (matches, total) => `${matches} von ${total} Modellen`,
    modelChoice: "Modell wählen",
    automaticRecommended: "Automatisch (empfohlen)",
    automaticUses: (model) => `nutzt ${model}`,
    automaticNone: "zurzeit kein Modell verfügbar",
    evidence: { approved: "fachlich geprüft", fallback: "Ersatzmodell, nicht fachlich geprüft", checked: "Grundprüfung bestanden, nicht fachlich geprüft", unchecked: "nicht für den Tutor geprüft", failed: "Grundprüfung nicht bestanden" },
    modelHints: { fast: "schnell", thorough: "gründlich" },
    chosenFromList: "aus der Liste gewählt",
    notCompared: "Dieses Modell ist nicht für den Tutor geprüft. Er kann damit Antworten falsch bewerten.",
    noRecommendation: "Für diesen Anbieter gibt es noch keine geprüften Modelle. Du kannst dir unten selbst eins aussuchen und damit experimentieren.",
    otherModel: (total, free) => free > 0 ? `Anderes Modell suchen (${total}, davon ${free} kostenlos)` : `Anderes Modell suchen (${total})`,
    freeModels: "Kostenlose Modelle",
    modelCost: {
      about: (amount) => `ca. ${amount} je 100 Anfragen`,
      below: (amount) => `unter ${amount} je 100 Anfragen`,
      free: "laut Preisliste kostenlos",
      note: "Die Kosten sind Schätzungen aus den Listenpreisen des Anbieters. Modelle, die lange nachdenken, können deutlich mehr kosten. Abgerechnet wird über deinen Key.",
    },
    automatic: "Automatisch",
    lastAnswerFrom: (model) => `Letzte Antwort von ${model}`,
    chosenByAutomatic: " (von „Automatisch“ gewählt)",
    automaticWith: (model) => `Automatisch (${model})`,
    substituteSuffix: " – Ersatz",
    pausedSuffix: " – pausiert",
    substituteAnswer: " (Ersatzmodell, nicht fachlich geprüft)",
    automaticSubstituteNote: "„Automatisch“ nutzt gerade ein Ersatzmodell, weil kein fachlich geprüftes Modell verfügbar ist.",
    modelCheck: {
      start: "Modell prüfen",
      again: "Modell erneut prüfen",
      cancel: "Prüfung abbrechen",
      note: (requests) => `Die Grundprüfung stellt dem Modell feste Testaufgaben. Sie sendet bis zu ${requests} Tutor-Anfragen mit deinem Key und verbraucht dein Kontingent. Das Ergebnis sehen alle auf diesem Server.`,
      running: (model, done, total) => total > 0 ? `Prüfung von ${model} läuft: ${done} von ${total} Anfragen` : `Prüfung von ${model} startet …`,
      passed: (date) => `Grundprüfung bestanden am ${date}. Das ist keine fachliche Freigabe.`,
      failedTechnical: (date) => `Grundprüfung nicht bestanden am ${date}: Das Modell liefert keine verwertbaren Antworten.`,
      failedSubject: (date) => `Grundprüfung nicht bestanden am ${date}: Das Modell bewertet Antworten falsch.`,
      passedSuffix: " – Grundprüfung bestanden",
      failedSuffix: " – Grundprüfung nicht bestanden",
    },
    difficulty: "Startschwierigkeit (1–100)",
    difficultyHelp: "Damit beginnt jede Lernrunde: 1 ist sehr leicht, 100 sehr schwer. Der Tutor passt die aktuelle Schwierigkeit nach bewerteten Antworten an.",
    effectiveDifficulty: (difficulty) => `aktuell ${difficulty}`,
    aspectPlanning: "Nach Aspekten des Sketches fragen",
    aspectPlanningHelp: "Der Tutor wählt seine Fragen nach den Aspekten des Sketches, etwa Variablen, Verzweigungen oder Schleifen, und bietet sie zur Auswahl an. Ausgeschaltet fragt er nach den Themen der Kursinhalte. Gilt ab der nächsten Frage.",
  },
  uml: {
    diagrams: { activity: "Aktivitätsdiagramm", class: "Klassendiagramm", sequence: "Sequenzdiagramm" },
    zoomedViewport: "Vergrößerte UML-Grafik, scrollbar",
    viewport: "UML-Grafik, scrollbar",
    keyboardHelp: "Mit den Pfeiltasten die Grafik verschieben; Pos1 zum Anfang, Ende zum Ende.",
    zoom: "UML-Grafik vergrößern",
    dialogTitle: "UML-Grafik zur aktuellen Frage",
    diagramLabel: "Diagramm",
    startNode: "Start",
    endNode: "Ende",
  },
};

const EN: TutorStepStrings = {
  pending: {
    question: "Tutor is writing a question …",
    answer: "Tutor is checking your input …",
    support: "Tutor is preparing the help …",
  },
  wayOut: { retry: "Try again", model: "Choose model", access: "Check access", "new-round": "Start new learning round" },
  retryWithAutomatic: "Try again with “Automatic”",
  sendCurrent: {
    question: "Your code changed since the error. “Start question” asks about the current code.",
    answer: "Code or answer changed since the error. “Send” sends the current version.",
    support: "Your code changed since the error. The help then refers to the current code.",
  },
  start: {
    intro: "The Tutor asks you questions about your sketch and gives you feedback on your answers.",
    setUp: "Set up Tutor",
    completed: "No further question is open. A new learning round continues from here.",
    startQuestion: "Start question",
    transparency: (provider) =>
      `The Tutor uses ${provider} with your personal API key. For questions, feedback and help, your current sketch is sent to ${provider}.`,
    broker: (provider) => `${provider} passes it on to the operator of the chosen model.`,
  },
  aspects: {
    label: "Deepen",
    automatic: "Automatic",
    noneInCourse: "The course content has no aspects for this sketch.",
    noneInSketch: "No aspect can be recognized in the sketch yet.",
    teacherFirst: "Your teacher's questions come first; then you can choose an aspect.",
    lookupFailed: "The aspects of the sketch cannot be determined right now.",
    levels: { "level-1": "Recognize", "level-2": "Explain", "level-3": "Predict", "level-4": "Change" },
    subject: (topic, level, levelName) => `${topic} · Level ${level} of 4: ${levelName}`,
  },
  question: {
    current: "Current question",
    answered: "Answered question",
    answeredSubject: (subject) => `Answered · ${subject}`,
    reflective: "Reflective question",
    previous: "Previous question",
    question: "Question",
    continue: "Continue to next question",
    graphicRenderFailed: "The graphic could not be displayed.",
  },
  composer: {
    placeholder: "Answer or follow-up question …",
    label: "Your answer or follow-up question",
    help: "Help with the current question",
    send: "Send",
    unlocked: (actions) => `New in the help for the current question: ${actions.map((action) => "“" + action + "”").join(" and ")}. It is up to you whether you use it.`,
  },
  entry: {
    ratingLabel: (rating) => `Understanding rating ${rating} of 5`,
    feedback: "Feedback",
    reflectiveFeedback: "Reflective feedback",
    yourAnswer: "Your answer",
    yourQuestion: "Your follow-up question",
    assisted: "after the model answer, not rated",
    referenceUsed: "Model answer · used as a solution aid",
    assumptions: "Assumptions",
    referenceNotApplicable: "The reviewed model answer no longer fits the current code, so none is shown.",
    referenceMissing: "There is no reviewed model answer for this question, so none is shown.",
    skippedPrevious: "Previous question skipped, not rated: ",
    skipped: "Question skipped, not rated: ",
    clarification: "Explanation of the question · not rated",
    hint: "Hint · not rated",
  },
  focus: {
    free: "Free Tutor: the questions refer to your current sketch.",
    active: (understood, total) => `Teacher's focus: ${understood} of ${total} areas understood`,
    paused: "Teacher's focus paused",
    done: "Teacher's focus completed",
    exhausted: (understood, total, open) => `Teacher's questions used up: ${understood} of ${total} areas understood. Open: ${open}`,
  },
  historyView: {
    back: "Back to question",
    title: "History",
    average: (average, count) => `Average understanding rating: ${average} of 5 from ${count} ${count === 1 ? "rated answer" : "rated answers"}`,
    empty: "No earlier steps yet.",
    locale: "en-US",
  },
  help: {
    clarify: "Explain question",
    hint: "Give hint",
    skip: "Skip question",
    reveal: "Show model answer",
    rulesSummary: "When is more help available?",
    rulesIntro: "Explanations and hints are not rated. You can keep answering yourself at any time.",
    referenceNone: "Model answer: there is no reviewed model answer for this question and your current code, not even after more answers.",
    referenceAfter: (attempts, left) => `Model answer: after ${attempts} of your own answers to this question (${left} to go). A correct answer is recognized at once.`,
    referenceUnlocked: "Model answer: unlocked. It appears only if you ask for it and counts as a solution aid.",
    skipUnlocked: "Skip: unlocked. The question is then not rated.",
    skipAfter: (clarifications, left) => `Skip: after ${clarifications} explanations of the question (${left} to go). Hints do not count.`,
    soFar: (answers, clarifications, referenceShown) =>
      `So far: ${answers} own ${enAnswers(answers)}, ${clarifications} ${enClarifications(clarifications)} of the question${referenceShown ? ", model answer viewed" : ""}.`,
  },
  settings: {
    back: "Back",
    backToQuestion: "Back to question",
    title: "Settings",
    change: "Change",
    useAutomatic: "Use Automatic",
    changeAccess: "Change access",
    changeModel: "Change model",
    access: "Access",
    keyEntered: "key entered",
    checkingKey: "Checking the key …",
    loadingModels: "Loading models …",
    explain: (setting) => `Explanation of “${setting}”`,
    notes: "Privacy, costs and terms",
    language: "Sprache / Language",
    provider: {
      label: "Provider",
      responsibility: "You choose the provider and the model yourself and are responsible for costs and for keeping to the terms. How well the Tutor asks and rates depends on the model.",
      subscription: "A chat subscription usually does not include API access.",
      terms: (provider) => `Terms of ${provider}`,
    },
    apiKey: "API key",
    clearKey: "Clear key",
    keyNote: "The key stays only in this browser tab and is not stored.",
    model: "Model",
    modelSearch: "Search models",
    modelMatches: (matches, total) => `${matches} of ${total} models`,
    modelChoice: "Choose a model",
    automaticRecommended: "Automatic (recommended)",
    automaticUses: (model) => `uses ${model}`,
    automaticNone: "no model available at the moment",
    evidence: { approved: "checked for subject accuracy", fallback: "substitute model, not checked for subject accuracy", checked: "basic check passed, not checked for subject accuracy", unchecked: "not checked for the Tutor", failed: "basic check failed" },
    modelHints: { fast: "fast", thorough: "thorough" },
    chosenFromList: "chosen from the list",
    notCompared: "This model has not been checked for the Tutor. The Tutor may rate answers wrongly with it.",
    noRecommendation: "There are no checked models for this provider yet. You can pick one below yourself and experiment with it.",
    otherModel: (total, free) => free > 0 ? `Search for another model (${total}, ${free} of them free)` : `Search for another model (${total})`,
    freeModels: "Free models",
    modelCost: {
      about: (amount) => `about ${amount} per 100 requests`,
      below: (amount) => `under ${amount} per 100 requests`,
      free: "free according to the price list",
      note: "Costs are estimates from the provider's list prices. Models that think for long can cost much more. Your key is billed.",
    },
    automatic: "Automatic",
    lastAnswerFrom: (model) => `Last answer from ${model}`,
    chosenByAutomatic: " (chosen by “Automatic”)",
    automaticWith: (model) => `Automatic (${model})`,
    substituteSuffix: " – substitute",
    pausedSuffix: " – paused",
    substituteAnswer: " (substitute model, not checked for subject accuracy)",
    automaticSubstituteNote: "“Automatic” is using a substitute model because no model checked for subject accuracy is available.",
    modelCheck: {
      start: "Check model",
      again: "Check model again",
      cancel: "Cancel check",
      note: (requests) => `The basic check gives the model fixed test tasks. It sends up to ${requests} Tutor requests with your key and uses your quota. Everyone on this server sees the result.`,
      running: (model, done, total) => total > 0 ? `Checking ${model}: ${done} of ${total} requests` : `Starting the check of ${model} …`,
      passed: (date) => `Basic check passed on ${date}. This is not an approval of subject accuracy.`,
      failedTechnical: (date) => `Basic check failed on ${date}: the model gives no usable answers.`,
      failedSubject: (date) => `Basic check failed on ${date}: the model rates answers wrongly.`,
      passedSuffix: " – basic check passed",
      failedSuffix: " – basic check failed",
    },
    difficulty: "Starting difficulty (1–100)",
    difficultyHelp: "Every learning round starts with it: 1 is very easy, 100 very hard. The Tutor adjusts the current difficulty after rated answers.",
    effectiveDifficulty: (difficulty) => `currently ${difficulty}`,
    aspectPlanning: "Ask by aspects of the sketch",
    aspectPlanningHelp: "The Tutor chooses its questions by the aspects of the sketch, such as variables, branches or loops, and offers them for selection. When off, it asks about the topics of the course content. Applies from the next question.",
  },
  uml: {
    diagrams: { activity: "Activity diagram", class: "Class diagram", sequence: "Sequence diagram" },
    zoomedViewport: "Enlarged UML graphic, scrollable",
    viewport: "UML graphic, scrollable",
    keyboardHelp: "Move the graphic with the arrow keys; Home to the start, End to the end.",
    zoom: "Enlarge UML graphic",
    dialogTitle: "UML graphic for the current question",
    diagramLabel: "Diagram",
    startNode: "Start",
    endNode: "End",
  },
};

export type TutorStrings = TutorCoreStrings & TutorStepStrings;

const STRINGS: Readonly<Record<TutorLanguage, TutorStrings>> = {
  de: { ...TUTOR_CORE_STRINGS.de, ...DE },
  en: { ...TUTOR_CORE_STRINGS.en, ...EN },
};

/** The Tutor texts, re-rendering when the learner switches the language. */
export function useTutorStrings(): TutorStrings {
  return STRINGS[useTutorLanguage()];
}
