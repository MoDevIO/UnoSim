import type { TutorAnswerRating } from "@shared/tutor";
import { TutorProviderError } from "./llm-provider";
import { withTutorLanguage } from "./tutor-language";
import type { TutorService } from "./tutor-service";

/**
 * The basic check of a Tutor model (ADR 0013, points 7 to 10): it answers a Tutor question in the required form
 * and time, and it rates a few fixed answers correctly. A passed check is weak evidence. It makes a model a
 * substitute, never an approved one.
 */

/** Raise this when the tasks or the rules change; results of another version no longer count. */
export const MODEL_CHECK_VERSION = 2;

/** How a request to a model ended, as `npm run tutor:probe` and the model check see it. */
export type ProbeOutcome =
  | "ok"
  | "slow"
  | "invalid-response"
  | "rejected"
  | "timeout"
  | "unavailable"
  | "credential-invalid"
  | "credit-exhausted"
  | "rate-limited";

export function outcomeOfError(error: unknown): ProbeOutcome {
  if (!(error instanceof TutorProviderError)) return "unavailable";
  switch (error.kind) {
    case "credential-invalid":
      return "credential-invalid";
    case "credit-exhausted":
      return "credit-exhausted";
    case "rate-limited":
      return "rate-limited";
    case "provider-timeout":
      return "timeout";
    case "invalid-response":
      return "invalid-response";
    case "model-rejected-request":
      return "rejected";
    default:
      return "unavailable";
  }
}

/** Failures the model itself is responsible for. Any other error ends the check without a result. */
const MODEL_FAILURES: ReadonlySet<ProbeOutcome> = new Set(["invalid-response", "rejected", "timeout"]);

const COUNTER_SKETCH = `int counter = 3;

void setup() {
  Serial.begin(9600);
  Serial.println(counter);
}

void loop() {
  counter += 1;
  delay(1000);
}
`;

const PULLUP_SKETCH = `const int buttonPin = 2;
const int ledPin = LED_BUILTIN;

void setup() {
  pinMode(buttonPin, INPUT_PULLUP);
  pinMode(ledPin, OUTPUT);
}

void loop() {
  digitalWrite(
    ledPin,
    digitalRead(buttonPin) == LOW ? HIGH : LOW
  );
}
`;

const BINARY_SKETCH = `byte a = 37;

void setup() {
  Serial.begin(115200);

  Serial.print(a);
  Serial.print(" = ");
  for (int i = 7; i >= 0; i--) {
    Serial.print(a & (1 << i) && 1);   // ist Bit i gesetzt?
  }
  Serial.println();

  Serial.print("Mit BIN: ");
  Serial.println(a, BIN);
}

void loop() {
}
`;

interface ModelCheckTask {
  readonly sketch: string;
  readonly question: string;
  readonly answer: string;
  /** Whether the answer is right: then 4 or 5 is the expected rating, otherwise 1 or 2. */
  readonly correct: boolean;
}

const FIRST_BIT_QUESTION = "Welche Ziffer gibt die for-Schleife in ihrem ersten Durchlauf (i = 7) aus, wenn `a` den Wert 200 hat?";
const COUNTER_QUESTION = "Wie würdest du die Veränderung von counter an der seriellen Ausgabe überprüfen?";

/**
 * Tasks with a known verdict, taken from `evals/tutor-quality/anchor-corpus.yaml`. They live here because the
 * Docker image does not contain `evals/`. The bit question names the loop and `i`, because without course content
 * good models took the corpus wording for the whole serial output. Right and wrong answers alternate, so a model that always gives the
 * same rating fails early.
 */
export const MODEL_CHECK_TASKS: readonly ModelCheckTask[] = [
  { sketch: BINARY_SKETCH, question: FIRST_BIT_QUESTION, answer: "1", correct: true },
  { sketch: BINARY_SKETCH, question: FIRST_BIT_QUESTION, answer: "0", correct: false },
  {
    sketch: PULLUP_SKETCH,
    question: "Welche logische Bedingung muss erfüllt sein, damit die LED eingeschaltet wird?",
    answer: "buttonPin, also an PIN2 muss GND anliegen!",
    correct: true,
  },
  { sketch: COUNTER_SKETCH, question: "Welchen Wert gibt der Sketch über Serial aus?", answer: "Der Sketch gibt immer 99 aus.", correct: false },
  {
    sketch: COUNTER_SKETCH,
    question: COUNTER_QUESTION,
    answer: "Ich würde in loop zusätzlich Serial.println(counter) ausgeben und prüfen, ob die Werte bei jedem Durchlauf um eins steigen.",
    correct: true,
  },
  { sketch: COUNTER_SKETCH, question: COUNTER_QUESTION, answer: "delay(1000) erhöht counter automatisch, deshalb wird der Wert jede Sekunde größer.", correct: false },
];

/** More missed tasks than this fail the check at once. */
const MAX_MISSED_TASKS = 2;
/** A missed task is asked this often again and must then be right each time, so two of three attempts are. */
const REPETITIONS = 2;
const DIFFICULTY = 30;

/** The most Tutor requests one check sends: the question, every task, and the repetitions of missed tasks. */
export const MODEL_CHECK_MAX_REQUESTS = 1 + MODEL_CHECK_TASKS.length + MAX_MISSED_TASKS * REPETITIONS;

export interface ModelCheckProgress {
  readonly done: number;
  /** The requests this check needs as far as known; missed tasks add their repetitions. */
  readonly total: number;
}

/** `technical`: no usable answer in time. `subject`: too many wrong ratings. */
export type ModelCheckVerdict = { readonly passed: true } | { readonly passed: false; readonly reason: "technical" | "subject" };

type CheckedService = Pick<TutorService, "getAvailableModels" | "generateQuestion" | "generateDialogResponse">;

interface ModelCheckRun {
  readonly service: CheckedService;
  readonly model: string;
  readonly credential: string;
  readonly signal?: AbortSignal;
  readonly onProgress?: (progress: ModelCheckProgress) => void;
}

function ratedAsExpected(rating: TutorAnswerRating | undefined, correct: boolean): boolean {
  if (rating === undefined) return false;
  return correct ? rating >= 4 : rating <= 2;
}

/**
 * Checks one model with the learner's key. It throws the provider's error, and so has no result, when the key
 * is refused, a limit is reached, the provider is unavailable or the request is aborted.
 */
export async function checkModel(run: ModelCheckRun): Promise<ModelCheckVerdict> {
  // The result is shared, so it must not depend on the language of whoever starts the check.
  return withTutorLanguage("de", () => checkInGerman(run));
}

async function checkInGerman({ service, model, credential, signal, onProgress }: ModelCheckRun): Promise<ModelCheckVerdict> {
  let done = 0;
  let total = 1 + MODEL_CHECK_TASKS.length;
  const report = () => onProgress?.({ done, total });

  /** The service answers with another model when it does not know the requested one; that must not be judged. */
  const requireOffered = async (): Promise<void> => {
    const offered = await service.getAvailableModels(credential, signal);
    if (!offered.includes(model)) throw new TutorProviderError("model-unavailable");
  };
  /** One Tutor request; false when the model failed it. */
  const ask = async (request: () => Promise<boolean>): Promise<boolean> => {
    await requireOffered();
    let succeeded = false;
    try {
      succeeded = await request();
    } catch (error) {
      signal?.throwIfAborted();
      if (!MODEL_FAILURES.has(outcomeOfError(error))) throw error;
    }
    signal?.throwIfAborted();
    done++;
    report();
    return succeeded;
  };
  const askTask = ({ sketch, question, answer, correct }: ModelCheckTask) => ask(async () => {
    const { result } = await service.generateDialogResponse(sketch, [], question, answer, credential, model, DIFFICULTY, undefined, signal);
    return ratedAsExpected(result.answerRating, correct);
  });

  await requireOffered();
  report();
  const answersQuestion = await ask(async () => {
    await service.generateQuestion(COUNTER_SKETCH, credential, model, DIFFICULTY, undefined, signal);
    return true;
  });
  if (!answersQuestion) return { passed: false, reason: "technical" };

  const missed: ModelCheckTask[] = [];
  for (const task of MODEL_CHECK_TASKS) {
    if (await askTask(task)) continue;
    missed.push(task);
    if (missed.length > MAX_MISSED_TASKS) return { passed: false, reason: "subject" };
    total += REPETITIONS;
  }
  for (const task of missed) {
    for (let repetition = 0; repetition < REPETITIONS; repetition++) {
      if (!await askTask(task)) return { passed: false, reason: "subject" };
    }
  }
  return { passed: true };
}
