import { TUTOR_UML_PROFILE } from "@shared/tutor-uml-profile";
import { parseApiError } from "@shared/api-error";
import { boundTutorUmlResponse, normalizeTutorUmlPayload } from "@/lib/tutor-uml-image";
import { aspectPlanningRequestField } from "@/lib/tutor-aspect-preference";
import { tutorLanguageRequestField } from "@/lib/tutor-language";
import { tutorCoreStrings, tutorErrorMessage } from "@/lib/tutor-core-strings";
import { tutorErrorPlace } from "@/lib/tutor-error-place";
import { rejectTutorDiagnosticResponse, bindTutorDiagnosticResponse, reportTutorGraphic, reportTutorReviewAction, reportTutorReviewRatingSummary, reportTutorReviewReset, setTutorDiagnosticsAvailable, tutorDiagnosticFetch, tutorRequestTrace } from "@/lib/tutor-diagnostics";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { TutorTranscriptContent, TutorTranscriptEntry } from "@/types/tutor-transcript";
import {
  type TutorDialogTurn,
  calculateNextTutorDifficulty,
  clampTutorDifficulty,
  tutorModelsResponseSchema,
  tutorResponseSchema,
  type TutorAnswerRating,
  type TutorAutomaticPreview,
  type TutorModelRecommendation,
  type TutorDifficulty,
  type TutorModelCheckResult,
  type TutorModelStatus,
  type TutorFocusProgress,
  type TutorResponse,
  type TutorCourseContentContext,
  type TutorSupportAction,
  type TutorSupportState,
} from "@shared/tutor";
import type { TutorSupportResponse } from "@shared/tutor-support";
import type { SupportOutcome } from "@/lib/tutor-support-request";
import type { TutorProviderId, TutorProviderInfo } from "@shared/tutor-providers";
import type { BoardId } from "@shared/boards";
import { INPUT_LIMITS } from "@shared/input-limits";
import { getServerCapabilities, type ServerCapabilities } from "@/lib/server-capabilities";
import { refreshExternalExamplesCatalog, resolveTutorCourseContent, useExternalExamples } from "@/lib/external-examples";
import { useTutorStartAspects, type TutorStartAspectsState } from "@/hooks/use-tutor-start-aspects";
import { useTutorModelCheck, type TutorModelCheck } from "@/hooks/use-tutor-model-check";
import { useTutorProvider, type TutorAccess } from "@/hooks/use-tutor-provider";
import { useEventCallback } from "@/hooks/use-event-callback";
import { readSetting, TUTOR_DIFFICULTY_SETTING, writeSetting } from "@/lib/settings-store";

export interface TutorConfig {
  readonly provider: string;
  /** What the server offers (ADR 0013); empty when it names none. */
  readonly providers?: readonly TutorProviderInfo[];
}

export interface TutorPanelState {
  readonly capabilities: ServerCapabilities;
  readonly config: TutorConfig;
  /** Another provider starts without key, model list and model choice. */
  readonly setProvider?: (provider: TutorProviderId) => void;
  readonly credential: string;
  readonly setCredential: (value: string) => void;
  readonly clearCredential: () => void;
  readonly selectedModel: string;
  readonly setSelectedModel: (value: string) => void;
  readonly lastUsedModel: string | null;
  /** The last answer came from a curated substitute model `Automatic` fell back to (ADR 0012, E1). */
  readonly lastAnswerSubstitute?: boolean;
  /** The server's role and health of each offered model; empty when the server sends none. */
  readonly modelStatus?: readonly TutorModelStatus[];
  /** The model `Automatic` would ask next; null when the server sends no preview. */
  readonly automaticPreview?: TutorAutomaticPreview | null;
  /** The models the server recommends for a choice by hand, best evidence first (ADR 0014). */
  readonly recommendedModels?: readonly TutorModelRecommendation[];
  /** The learner's own check of a model (ADR 0013). */
  readonly modelCheck?: TutorModelCheck;
  readonly configuredDifficulty: TutorDifficulty;
  readonly effectiveDifficulty: TutorDifficulty;
  readonly setConfiguredDifficulty: (value: number) => void;
  readonly sessionRating: number | null;
  readonly ratedAnswerCount: number;
  readonly availableModels: readonly string[];
  readonly modelsLoading: boolean;
  readonly loadModels: () => Promise<void>;
  readonly question: TutorResponse | null;
  /** Where the learner stands in the teacher's focus; null without a focus. */
  readonly focusProgress: TutorFocusProgress | null;
  /** The aspect the learner chose to deepen; null without a choice. It applies from the next planned question. */
  readonly aspectFocus: string | null;
  /** Chooses the aspect; with a sketch and an open question the Tutor asks about the chosen aspect at once. */
  readonly setAspectFocus: (aspectId: string | null, sketch?: string | TutorSketch) => void;
  /** The aspects a new learning round can start with, for the start screen; it asks no provider. */
  readonly startAspects: TutorStartAspectsState;
  /** Looks the start aspects up for this sketch, after a pause in editing; an unchanged sketch is not asked again. */
  readonly refreshStartAspects: (sketch: string | TutorSketch) => void;
  readonly history: readonly TutorDialogTurn[];
  /** Everything the learner sees in order: answers, clarifications, hints, the reference answer and skips. */
  readonly transcript: readonly TutorTranscriptEntry[];
  /** Server-owned learning-support state of the asked question (LearningQuestions 3.10). */
  readonly support: TutorSupportState | null;
  /** Set when skipping ended the dialog because no further question was left. */
  readonly completed: boolean;
  readonly requestSupport: (action: TutorSupportAction, sketch: string | TutorSketch) => Promise<void>;
  readonly answer: string;
  readonly setAnswer: (value: string) => void;
  readonly submitAnswer: (sketch: string | TutorSketch) => Promise<void>;
  /**
   * Set while an answer closed its question and the next step waits behind `Weiter zur nächsten Frage`
   * (LearningQuestions 10.7): the answered question stays shown, and no answer or help can be sent.
   */
  readonly awaitingNext: boolean;
  /** Shows the next step that was already received; no request, nothing is counted again. */
  readonly continueToNextQuestion: () => void;
  readonly resetDialog: () => void;
  readonly isLoading: boolean;
  readonly error: string | null;
  /** The server's code of the failure, or the code a local check stands in for; the panel picks its way out by it. */
  readonly errorCode: string | null;
  /** What the failed request was, while its failure is shown; null when nothing failed or a check failed. */
  readonly failedRequest: TutorFailedRequestKind | null;
  /**
   * Repeats exactly the request that failed, with its content and action id (R-SUP-1), the model list included.
   * Null when nothing failed, or when the code or the draft changed since: sending again is then a new action
   * with the current inputs, and a repeat must never mix the old content with the new (review of 08f71c96b).
   */
  readonly retryFor: (current: string | TutorSketch) => (() => void) | null;
  /**
   * Repeats the failed request with `Automatic` instead of the manually chosen model, with the same content
   * and action id (R-SUP-1), and keeps `Automatic` selected. Null where `retryFor` is null, for the model list,
   * with `Automatic` already selected, or for a failure a different model does not help (LearningQuestions 10.7).
   */
  readonly retryWithAutomaticFor?: (current: string | TutorSketch) => (() => void) | null;
  /** What the running request does, for the waiting message. */
  readonly pendingRequest: TutorRequestKind;
  /** Starts a question; `startFocus` is the aspect chosen on the start screen, kept across a new round. */
  readonly generateQuestion: (sketch: string | TutorSketch, startFocus?: string) => Promise<void>;
}

/**
 * What a Tutor request is about (LearningQuestions SSOT): the entry file `code`, the other files of the
 * project as `POST /api/compile` receives them, and the selected board. A string is a lone sketch.
 */
export interface TutorSketch {
  readonly code: string;
  readonly headers?: readonly { readonly name: string; readonly content: string }[];
  readonly entryFile?: string;
  readonly board?: BoardId;
}

/** The learner's requests that the panel waits for. */
export type TutorRequestKind = "question" | "answer" | "support";

/** A failed request with all it sent, so that a repeat sends the same content with the same action id. */
type TutorFailedRequest = (
  | { readonly kind: "models" }
  | { readonly kind: "question"; readonly graphicsProfile?: typeof TUTOR_UML_PROFILE | null; readonly sketch: TutorSketch; readonly difficulty: TutorDifficulty; readonly aspectFocus?: string }
  | { readonly kind: "answer"; readonly graphicsProfile?: typeof TUTOR_UML_PROFILE | null; readonly sketch: TutorSketch; readonly answer: string; readonly actionId?: string }
  | { readonly kind: "support"; readonly graphicsProfile?: typeof TUTOR_UML_PROFILE | null; readonly action: TutorSupportAction; readonly sketch: TutorSketch; readonly actionId: string }) & { readonly diagnosticTraceId?: string };

export type TutorFailedRequestKind = TutorFailedRequest["kind"];

/** One entry of what the learner sees, in the order it happened. */

const withEntryId = (entry: TutorTranscriptContent): TutorTranscriptEntry => ({ ...entry, id: globalThis.crypto.randomUUID() });

/** A typed question about the question or a request for help: shown with its explanation, not rated (R-SUP-1). */
function typedHelpEntry(response: TutorResponse, question: string, learnerText: string): TutorTranscriptContent | null {
  const input = response.learnerInput ?? "answer";
  if (input === "answer") return null;
  return { kind: input === "clarification" ? "clarification" : "hint", question, text: response.feedback ?? "", learnerText };
}

const asTutorSketch = (sketch: string | TutorSketch): TutorSketch => (typeof sketch === "string" ? { code: sketch } : sketch);

function sketchRequestFields({ code, headers, entryFile, board }: TutorSketch) {
  return { code, ...(headers?.length ? { headers } : {}), ...(entryFile ? { entryFile } : {}), ...(board ? { board } : {}) };
}

/** The sketch as a request sends it; equal keys mean the same project, files and board. */
const sketchKey = (sketch: TutorSketch): string => JSON.stringify(sketchRequestFields(sketch));

/** A failed Tutor request with the code the panel uses to offer the matching way out (LearningQuestions 10.7). */
class TutorRequestError extends Error {
  constructor(readonly code: string | null, message: string) {
    super(message);
    this.name = "TutorRequestError";
  }
}

function getErrorMessage(body: unknown): string {
  return tutorErrorMessage(getErrorCode(body));
}

function getErrorCode(body: unknown): string | undefined {
  return parseApiError(body)?.code;
}

function getTutorFailure(body: unknown): Error {
  if (getErrorCode(body) === "COURSE_CONTENT_STALE") {
    // The server moved on to a newer Course revision; refresh the catalog so the Examples menu offers it.
    refreshExternalExamplesCatalog().catch(() => undefined);
  }
  return new TutorRequestError(getErrorCode(body) ?? null, getErrorMessage(body));
}

/** The code of the first missing precondition of an answer, if any. */
function getSubmitAnswerValidationError({
  question,
  code,
  answer,
  credential,
}: {
  question: TutorResponse | null;
  code: string;
  answer: string;
  credential: string;
}): string | undefined {
  if (!question) return "NO_QUESTION";
  if (!code.trim()) return "NO_CODE";
  if (!answer.trim()) return "NO_ANSWER";
  if (!credential.trim()) return "CREDENTIAL_REQUIRED";
  return undefined;
}

/** Failures of a manually chosen model that `Automatic`, which may switch models, can get past. */
const AUTOMATIC_WAY_OUT_CODES: ReadonlySet<string> = new Set([
  "MODEL_UNAVAILABLE",
  "MODEL_REQUEST_REJECTED",
  "PROVIDER_TIMEOUT",
  "PROVIDER_UNAVAILABLE",
  "PROVIDER_RATE_LIMITED",
]);

function getRequestedModel(selectedModel: string, availableModels: readonly string[]): string | undefined {
  if (selectedModel === "auto") return undefined;
  return availableModels.includes(selectedModel) ? selectedModel : undefined;
}

/** What every question, answer and support request says about the learner's settings. */
function learnerRequestFields(
  access: TutorAccess,
  requestedModel: string | undefined,
  difficulty: TutorDifficulty,
  graphicsProfile: typeof TUTOR_UML_PROFILE | null,
) {
  return {
    ...access,
    ...(requestedModel ? { model: requestedModel } : {}),
    difficulty,
    ...aspectPlanningRequestField(),
    ...tutorLanguageRequestField(),
    ...(graphicsProfile ? { graphicsProfile } : {}),
  };
}

function getCourseContentRequest(
  courseContentSession: string | undefined,
  courseContent: TutorCourseContentContext | undefined,
): { courseContentSession?: string; courseContent?: TutorCourseContentContext } {
  if (courseContentSession) return { courseContentSession };
  if (courseContent) return { courseContent };
  return {};
}

/** The aspect chosen on the start screen, as a field of the first question of a round. */
function startFocusField(startFocus: string | undefined): { aspectFocus?: string } {
  return startFocus ? { aspectFocus: startFocus } : {};
}

/** The learner's aspect choice as request fields; only a question of the aspect flow offers a choice. */
function aspectRequestFields(question: TutorResponse | null, aspectFocus: string | null, refocus: boolean): { aspectFocus?: string | null; refocus?: true } {
  if (!question?.aspectChoices?.length) return {};
  return refocus ? { aspectFocus, refocus: true } : { aspectFocus };
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * One answered question of the history: identity and learning metadata belong to the question that was
 * asked, feedback and rating to the response. The response's other metadata describe the next question.
 */
function buildDialogTurn(
  question: TutorResponse,
  answer: string,
  response: TutorResponse,
): TutorDialogTurn {
  const baseTurn = {
    question: question.question,
    answer,
    ...(response.feedback ? { feedback: response.feedback } : {}),
    ...buildDialogTurnMetadata(question),
  };
  if (response.responseStyle === "philosophical") {
    return { ...baseTurn, responseStyle: "philosophical" };
  }
  return {
    ...baseTurn,
    responseStyle: "normal",
    ...(response.answerRating === undefined ? {} : { answerRating: response.answerRating }),
  };
}

const DIALOG_TURN_METADATA = [
  "topicId", "conceptId", "questionId", "indicatorId", "questionKind", "strategyId", "strategySource",
  "contentRevision", "learningPhase", "activeTopicId", "masteredTopicIds", "progressionBlockedReason", "extensionTargetTopicId",
] as const;

function buildDialogTurnMetadata(response: TutorResponse): Partial<Pick<TutorDialogTurn, (typeof DIALOG_TURN_METADATA)[number]>> {
  return Object.fromEntries(DIALOG_TURN_METADATA.flatMap((field) => (response[field] ? [[field, response[field]]] : [])));
}

function collectAnswerRatings(history: readonly TutorDialogTurn[]): readonly TutorAnswerRating[] {
  return history.flatMap((turn) => turn.answerRating === undefined ? [] : [turn.answerRating]);
}

function buildDialogResponseUpdate(
  currentHistory: readonly TutorDialogTurn[],
  currentQuestion: TutorResponse,
  submittedAnswer: string,
  response: TutorResponse,
  currentSession: string | undefined,
): {
  readonly nextHistory: readonly TutorDialogTurn[];
  readonly answerRatings?: readonly TutorAnswerRating[];
  readonly nextSession?: string;
  readonly lastUsedModel?: string;
  readonly lastAnswerSubstitute?: boolean;
} {
  const nextHistory = [
    ...currentHistory,
    buildDialogTurn(currentQuestion, submittedAnswer, response),
  ].slice(-INPUT_LIMITS.tutor.maxHistoryEntries);
  const answerRatings = response.responseStyle === "normal" && response.answerRating !== undefined
    ? collectAnswerRatings(nextHistory)
    : undefined;
  return {
    nextHistory,
    ...(answerRatings === undefined ? {} : { answerRatings }),
    nextSession: response.courseContentSession ?? currentSession,
    ...(response.responseStyle === "normal" ? { lastUsedModel: response.model, lastAnswerSubstitute: response.modelSubstitute === true } : {}),
  };
}

/** The id of a learner action; the same action (same question, kind and input) keeps its id until it succeeded. */
function actionIdFor(pending: { current: { readonly key: string; readonly actionId: string } | null }, key: string): string {
  if (pending.current?.key !== key) pending.current = { key, actionId: globalThis.crypto.randomUUID() };
  return pending.current.actionId;
}

function supportBinding(support: TutorSupportState, actionId: string) {
  return { supportSession: support.session, questionHandle: support.questionHandle, actionId };
}

/**
 * The action id of an answer. The same answer to the same code keeps its id; another answer or other code is
 * another action, because the server keeps a result per id.
 */
/** The action id and binding of an answer; none outside the support cycle, the failed one's id on a repeat. */
function answerBindingFor(
  support: TutorSupportState | null,
  answer: string,
  sketch: TutorSketch,
  pending: { current: { readonly key: string; readonly actionId: string } | null },
  repeatedActionId?: string,
  graphicsProfile?: typeof TUTOR_UML_PROFILE | null,
) {
  if (!support) return { actionId: undefined, binding: {} };
  const actionId = repeatedActionId ?? actionIdFor(pending, `${support.questionHandle}|answer|${answer}|${sketchKey(sketch)}|${graphicsProfile ?? "legacy"}`);
  return { actionId, binding: supportBinding(support, actionId) };
}

/**
 * Whether an answer closed its question. The server says so in the support cycle; a new question handle alone
 * is no sign, because changed code binds the open question anew (review of 2356be848, R1). Outside the cycle
 * a weak answer is followed by another question text.
 */
function answerAdvanced(asked: TutorResponse, response: TutorResponse): boolean {
  if (response.questionStatus) return response.questionStatus === "closed";
  return response.question !== asked.question;
}

/** An answered turn; after the reference answer it is marked as not rated (R-SUP-5). */
function answerEntry(turn: TutorDialogTurn, support: TutorSupportState | null): TutorTranscriptContent {
  return support?.referenceShown ? { kind: "turn", turn, assisted: true } : { kind: "turn", turn };
}

/** Sends a question or dialog request; null when the request was aborted. */
async function postTutorRequest(path: "/api/tutor/question" | "/api/tutor/dialog", body: Record<string, unknown>, signal: AbortSignal, diagnosticTraceId?: string, graphicsProfile?: string | null): Promise<{ readonly data: TutorResponse } | null> {
  const response = await tutorDiagnosticFetch(path, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    signal,
    body: JSON.stringify(body),
  }, { traceId: diagnosticTraceId });
  const payload: unknown = await response.json().catch(() => null);
  if (signal.aborted) return null;
  if (!response.ok) throw getTutorFailure(payload);
  const parsed = tutorResponseSchema.safeParse(normalizeTutorUmlPayload(payload, graphicsProfile));
  if (!parsed.success) { rejectTutorDiagnosticResponse(payload); throw new TutorRequestError("INVALID_PROVIDER_RESPONSE", tutorCoreStrings().errors.invalidResponse); }
  bindTutorDiagnosticResponse(payload, parsed.data);
  return { data: parsed.data };
}

export function useTutor(
  capabilities: ServerCapabilities = getServerCapabilities(true),
): TutorPanelState {
  const { learningSituation } = useExternalExamples();
  // Set when a dialog starts: the dialog stays with its context until the next learning situation.
  const dialogCourseContent = useRef<TutorCourseContentContext | undefined>(undefined);
  const [courseContentSession, setCourseContentSession] = useState<string | undefined>();
  const umlProfile = useRef<typeof TUTOR_UML_PROFILE | undefined>(undefined);
  const startGraphicsProfile = useCallback(() => umlProfile.current, []);
  const startAspectLookup = useTutorStartAspects(startGraphicsProfile, learningSituation);
  const lookUpStartAspects = startAspectLookup.refreshStartAspects;
  const refreshStartAspects = useCallback((input: string | TutorSketch) => lookUpStartAspects(sketchRequestFields(asTutorSketch(input))), [lookUpStartAspects]);
  const { startAspects } = startAspectLookup;
  const [credential, setCredential] = useState("");
  const [selectedModel, setSelectedModel] = useState("auto");
  const [lastUsedModel, setLastUsedModel] = useState<string | null>(null);
  const [lastAnswerSubstitute, setLastAnswerSubstitute] = useState(false);
  const [modelStatus, setModelStatus] = useState<readonly TutorModelStatus[]>([]);
  const [automaticPreview, setAutomaticPreview] = useState<TutorAutomaticPreview | null>(null);
  const [recommendedModels, setRecommendedModels] = useState<readonly TutorModelRecommendation[]>([]);
  const keepCheckResult = useEventCallback((model: string, check: TutorModelCheckResult) => {
    setModelStatus((current) => current.map((status) => status.model === model ? { ...status, check } : status));
    // The check gave `Automatic` its first model or took its current one: the server names the new choice.
    if (automaticPreview?.model === (check.passed ? null : model)) void loadModels();
  });
  const leaveProvider = useEventCallback(() => {
    abortPendingTutorRequests();
    setTutorCredential("");
    setLastUsedModel(null);
  });
  const { access, config, offerProviders, chooseProvider } = useTutorProvider(credential, leaveProvider);
  const modelCheck = useTutorModelCheck(access, keepCheckResult);
  const [configuredDifficulty, setConfiguredDifficulty] = useState<TutorDifficulty>(() => readSetting(TUTOR_DIFFICULTY_SETTING));
  const [effectiveDifficulty, setEffectiveDifficulty] = useState<TutorDifficulty>(() => configuredDifficulty);
  const [availableModels, setAvailableModels] = useState<readonly string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [question, setQuestion] = useState<TutorResponse | null>(null);
  const [focusProgress, setFocusProgress] = useState<TutorFocusProgress | null>(null);
  const [aspectFocus, setAspectFocus] = useState<string | null>(null);
  // Requests read the choice from a ref, so choosing does not rebuild the request callbacks.
  const aspectFocusRef = useRef<string | null>(null);
  // Set for the one support request that leaves the open question because the learner chose an aspect.
  const refocusPending = useRef(false);
  const chooseAspectFocus = useCallback((aspectId: string | null) => {
    aspectFocusRef.current = aspectId;
    setAspectFocus(aspectId);
  }, []);
  const [history, setHistory] = useState<readonly TutorDialogTurn[]>([]);
  const [transcript, setTranscript] = useState<readonly TutorTranscriptEntry[]>([]);
  const [support, setSupport] = useState<TutorSupportState | null>(null);
  const [completed, setCompleted] = useState(false);
  // The next step an answer already received, held back until the learner reads the feedback and goes on.
  const [heldNext, setHeldNext] = useState<{ readonly question: TutorResponse; readonly support: TutorSupportState | null } | null>(null);
  // A retry of the same action keeps its id, so the server counts it once (LearningQuestions R-SUP-1).
  const graphicSubjects = useRef<{ question: object | null; held: object | null }>({ question: null, held: null });
  graphicSubjects.current = { question, held: heldNext?.question ?? null };
  const pendingAction = useRef<{ readonly key: string; readonly actionId: string } | null>(null);
  const [answer, setAnswer] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [pendingRequest, setPendingRequest] = useState<TutorRequestKind>("question");
  // The failure keeps the request it belongs to, so a repeat can never send another one (review R1).
  const [failure, setFailure] = useState<{ readonly message: string; readonly code: string | null; readonly request?: TutorFailedRequest } | null>(null);
  const error = failure?.message ?? null;
  const errorCode = failure?.code ?? null;
  const clearError = useCallback(() => setFailure(null), []);
  const fail = useCallback((code: string) => setFailure({ message: tutorErrorMessage(code), code }), []);
  const failWith = useCallback((requestError: unknown, request: TutorFailedRequest) => {
    if (requestError instanceof TutorRequestError) setFailure({ message: requestError.message, code: requestError.code, request });
    else setFailure({ message: requestError instanceof Error ? requestError.message : tutorCoreStrings().errors.generic, code: null, request });
  }, []);
  const canLoadConfigOnMount = useRef(capabilities.canUseTutor);
  const activeTutorRequests = useRef(new Set<AbortController>());
  const loadingRequest = useRef<AbortController | null>(null);
  const abortPendingTutorRequests = useCallback(() => {
    for (const controller of activeTutorRequests.current) controller.abort();
    activeTutorRequests.current.clear();
  }, []);

  // Credential, model, start difficulty and the chosen aspect stay; a new project or course is a new learning
  // situation. The start screen offers the aspect only while the sketch still has it.
  const clearDialog = useCallback((startDifficulty: TutorDifficulty) => {
    for (const subject of new Set([graphicSubjects.current.question, graphicSubjects.current.held])) {
      if (subject) reportTutorGraphic(subject, { stage: "browser", outcome: "discarded", reason: "context-changed" });
    }
    graphicSubjects.current = { question: null, held: null };
    reportTutorReviewReset();
    abortPendingTutorRequests();
    // The aborted request may still wait for the shared catalog; the new situation must not wait with it.
    loadingRequest.current = null;
    setIsLoading(false);
    dialogCourseContent.current = undefined;
    setCourseContentSession(undefined);
    setHistory([]);
    setTranscript([]);
    setSupport(null);
    setCompleted(false);
    setHeldNext(null);
    pendingAction.current = null;
    setQuestion(null);
    setFocusProgress(null);
    setAnswer("");
    clearError();
    setEffectiveDifficulty(startDifficulty);
  }, [abortPendingTutorRequests, clearError]);

  // A new learning situation starts over at the configured difficulty; changing that difficulty alone does not.
  const startOver = useEventCallback(() => clearDialog(configuredDifficulty));
  useEffect(() => {
    startOver();
  }, [startOver, learningSituation]);

  useEffect(() => () => abortPendingTutorRequests(), [abortPendingTutorRequests]);

  const takeProviders = useEventCallback(offerProviders);
  useEffect(() => {
    if (!canLoadConfigOnMount.current) return;
    let cancelled = false;
    fetch("/api/config", { cache: "no-store", credentials: "include" })
      .then(async (response) => {
        if (!response.ok) throw new Error("Tutor configuration is unavailable.");
        return response.json() as Promise<{ tutor?: object; tutorProviders?: unknown; tutorDiagnosticsAvailable?: boolean; tutorGraphics?: { profiles?: unknown; available?: boolean } }>;
      })
      .then((data) => {
        if (cancelled) return;
        umlProfile.current = Array.isArray(data.tutorGraphics?.profiles) && data.tutorGraphics.profiles.includes(TUTOR_UML_PROFILE) ? TUTOR_UML_PROFILE : undefined;
        if (!data.tutor) return;
        if (typeof data.tutorDiagnosticsAvailable === "boolean") setTutorDiagnosticsAvailable(data.tutorDiagnosticsAvailable);
        takeProviders(data.tutorProviders);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [takeProviders]);

  const setTutorCredential = useCallback((value: string) => {
    setCredential(value);
    setAvailableModels([]);
    setModelStatus([]);
    setAutomaticPreview(null);
    setSelectedModel("auto");
    setFailure(null);
  }, []);

  /** Another model settles a failure of the previous one. */
  const chooseModel = useCallback((value: string) => {
    if (value === selectedModel) return;
    setSelectedModel(value);
    setFailure((current) => current && tutorErrorPlace(current.code, current.request?.kind) === "model" ? null : current);
  }, [selectedModel]);

  const clearCredential = useCallback(() => setTutorCredential(""), [setTutorCredential]);

  const loadModels = useCallback(async (diagnosticTraceId?: string) => {
    if (!capabilities.canUseTutor) return;
    // Opening the settings loads the list: the failure of a learning request stays, to be shown at its cause.
    setFailure((current) => current?.request && current.request.kind !== "models" ? current : null);
    if (!credential.trim()) {
      fail("CREDENTIAL_REQUIRED");
      return;
    }

    setModelsLoading(true);
    const controller = new AbortController();
    activeTutorRequests.current.add(controller);
    try {
      const response = await tutorDiagnosticFetch("/api/tutor/models", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(access),
        signal: controller.signal,
      }, { traceId: diagnosticTraceId });
      const body: unknown = await response.json().catch(() => null);
      if (controller.signal.aborted) return;
      if (!response.ok) throw new TutorRequestError(getErrorCode(body) ?? null, getErrorMessage(body));
      const parsed = tutorModelsResponseSchema.safeParse(body);
      if (!parsed.success) { rejectTutorDiagnosticResponse(body); throw new TutorRequestError("INVALID_PROVIDER_RESPONSE", tutorCoreStrings().errors.invalidModelList); }
      bindTutorDiagnosticResponse(body, parsed.data);
      setAvailableModels(parsed.data.models);
      setModelStatus(parsed.data.modelStatus ?? []);
      setAutomaticPreview(parsed.data.automatic ?? null);
      setRecommendedModels(parsed.data.recommended ?? []);
      setSelectedModel((current) => current === "auto" || parsed.data.models.includes(current) ? current : "auto");
    } catch (requestError) {
      if (controller.signal.aborted || isAbortError(requestError)) return;
      setAvailableModels([]);
      setModelStatus([]);
      setAutomaticPreview(null);
      setRecommendedModels([]);
      setSelectedModel("auto");
      failWith(requestError, { kind: "models", diagnosticTraceId: tutorRequestTrace(controller.signal) });
    } finally {
      activeTutorRequests.current.delete(controller);
      setModelsLoading(false);
    }
  }, [access, capabilities, credential, fail, failWith]);

  // An aborted request ends after its successor started; only the newest one ends the loading state.
  const finishLoading = useCallback((controller: AbortController) => {
    if (loadingRequest.current !== controller) return;
    loadingRequest.current = null;
    setIsLoading(false);
  }, []);

  const requestQuestion = useCallback(async (sketch: TutorSketch, requestDifficulty: TutorDifficulty, diagnosticTraceId?: string, graphicsProfile: typeof TUTOR_UML_PROFILE | null = umlProfile.current ?? null, startFocus?: string) => {
    if (!capabilities.canUseTutor) return;
    clearError();
    if (!sketch.code.trim()) {
      fail("NO_CODE");
      return;
    }
    if (!credential.trim()) {
      fail("CREDENTIAL_REQUIRED");
      return;
    }
    const requestedModel = getRequestedModel(selectedModel, availableModels);
    if (selectedModel !== "auto" && !requestedModel) setSelectedModel("auto");

    setIsLoading(true);
    setPendingRequest("question");
    const controller = new AbortController();
    activeTutorRequests.current.add(controller);
    loadingRequest.current = controller;
    try {
      const courseContent = await resolveTutorCourseContent(controller.signal);
      if (controller.signal.aborted) return;
      dialogCourseContent.current = courseContent;
      const result = await postTutorRequest("/api/tutor/question", {
        ...sketchRequestFields(sketch),
        ...learnerRequestFields(access, requestedModel, requestDifficulty, graphicsProfile),
        // A new learning question starts a fresh didactic session (LearningQuestions SSOT 2.3).
        ...getCourseContentRequest(undefined, courseContent),
        ...startFocusField(startFocus),
        learningSupport: true,
      }, controller.signal, diagnosticTraceId, graphicsProfile);
      if (!result) return;
      const { data } = result;
      setQuestion(boundTutorUmlResponse(data, []));
      setSupport(data.support ?? null);
      setCompleted(false);
      setFocusProgress(data.focusProgress ?? null);
      setCourseContentSession(data.courseContentSession);
      setLastUsedModel(data.model);
      setLastAnswerSubstitute(data.modelSubstitute === true);
      setAnswer("");
    } catch (requestError) {
      if (controller.signal.aborted || isAbortError(requestError)) return;
      failWith(requestError, { kind: "question", graphicsProfile, sketch, difficulty: requestDifficulty, ...startFocusField(startFocus), diagnosticTraceId: tutorRequestTrace(controller.signal) });
    } finally {
      activeTutorRequests.current.delete(controller);
      finishLoading(controller);
    }
  }, [access, availableModels, capabilities, credential, fail, failWith, finishLoading, selectedModel, clearError]);

  const resetDialog = useCallback(() => clearDialog(configuredDifficulty), [clearDialog, configuredDifficulty]);

  const generateQuestion = useCallback(async (input: string | TutorSketch, startFocus?: string) => {
    if (!capabilities.canUseTutor) return;
    const sketch = asTutorSketch(input);
    // Any dialog state ends here, also a dialog completed by skipping without an answer (review R8).
    if (question !== null || history.length > 0 || transcript.length > 0 || completed) {
      resetDialog();
      // The aspect chosen on the start screen belongs to the new round; without one it plans automatically.
      chooseAspectFocus(startFocus ?? null);
      await requestQuestion(sketch, configuredDifficulty, undefined, undefined, startFocus);
      return;
    }
    await requestQuestion(sketch, effectiveDifficulty, undefined, undefined, startFocus);
  }, [capabilities, chooseAspectFocus, completed, configuredDifficulty, effectiveDifficulty, history.length, question, requestQuestion, resetDialog, transcript.length]);

  // Everything an answer books is applied at once; only showing the next question waits for the learner.
  const applyDialogResponse = useCallback((response: TutorResponse, update: ReturnType<typeof buildDialogResponseUpdate>) => {
    setHistory(update.nextHistory);
    if (update.answerRatings !== undefined) {
      setEffectiveDifficulty((current) => calculateNextTutorDifficulty(current, update.answerRatings!));
    }
    setFocusProgress((current) => response.focusProgress ?? current);
    setCourseContentSession(update.nextSession);
    if (update.lastUsedModel !== undefined) setLastUsedModel(update.lastUsedModel);
    if (update.lastAnswerSubstitute !== undefined) setLastAnswerSubstitute(update.lastAnswerSubstitute);
    setAnswer("");
  }, []);

  /**
   * Shows what an answer brought: a typed question about the question as unrated help; otherwise the rated
   * turn, booked at once, with the next question held back when the answer closed its question.
   */
  const applyAnswerResult = useCallback((response: TutorResponse, asked: {
    readonly question: TutorResponse;
    readonly history: readonly TutorDialogTurn[];
    readonly support: TutorSupportState | null;
    readonly answer: string;
  }) => {
    const helpEntry = typedHelpEntry(response, asked.question.question, asked.answer);
    if (helpEntry) {
      if (response.support) setSupport(response.support);
      setTranscript((current) => [...current, withEntryId(helpEntry)]);
      setCourseContentSession(response.courseContentSession ?? courseContentSession);
      setAnswer("");
      return;
    }
    const update = buildDialogResponseUpdate(asked.history, asked.question, asked.answer, response, courseContentSession);
    setTranscript((current) => [...current, withEntryId(answerEntry(update.nextHistory.at(-1)!, asked.support))]);
    applyDialogResponse(response, update);
    if (answerAdvanced(asked.question, response)) {
      reportTutorGraphic(response, { stage: "browser", outcome: "held", reason: "awaiting-continue" });
      reportTutorReviewAction(response, "held");
      setHeldNext({ question: response, support: response.support ?? null });
      return;
    }
    // A weak answer: the same question stays open and editable, with the server's new counts.
    setQuestion(response);
    if (response.support) setSupport(response.support);
  }, [applyDialogResponse, courseContentSession]);

  /** Sends one answer as it is given; a repeat passes the action id of the failed attempt (R-SUP-1). */
  const sendAnswer = useCallback(async (sketch: TutorSketch, submittedAnswer: string, repeatedActionId?: string, diagnosticTraceId?: string, graphicsProfile: typeof TUTOR_UML_PROFILE | null = umlProfile.current ?? null) => {
    if (!question || heldNext) return;
    const requestedModel = getRequestedModel(selectedModel, availableModels);
    if (selectedModel !== "auto" && !requestedModel) setSelectedModel("auto");
    const currentQuestion = question;
    const currentHistory = history;
    const currentSupport = support;
    const { actionId, binding } = answerBindingFor(currentSupport, submittedAnswer, sketch, pendingAction, repeatedActionId, graphicsProfile);

    clearError();
    setIsLoading(true);
    setPendingRequest("answer");
    const controller = new AbortController();
    activeTutorRequests.current.add(controller);
    loadingRequest.current = controller;
    try {
      const parsed = await postTutorRequest("/api/tutor/dialog", {
        ...sketchRequestFields(sketch),
        history: currentHistory,
        question: currentQuestion.question,
        answer: submittedAnswer,
        ...learnerRequestFields(access, requestedModel, effectiveDifficulty, graphicsProfile),
        ...getCourseContentRequest(courseContentSession, dialogCourseContent.current),
        ...aspectRequestFields(question, aspectFocusRef.current, false),
        ...binding,
      }, controller.signal, diagnosticTraceId, graphicsProfile);
      if (!parsed) return;
      pendingAction.current = null;
      const bounded = boundTutorUmlResponse(parsed.data, [currentQuestion]);
      bindTutorDiagnosticResponse(parsed.data, bounded);
      applyAnswerResult(bounded, { question: currentQuestion, history: currentHistory, support: currentSupport, answer: submittedAnswer });
    } catch (requestError) {
      // Keep the current question, answer, and history intact so a failed
      // request can be retried deliberately by the learner.
      if (controller.signal.aborted || isAbortError(requestError)) return;
      failWith(requestError, { kind: "answer", graphicsProfile, sketch, answer: submittedAnswer, ...(actionId ? { actionId } : {}), diagnosticTraceId: tutorRequestTrace(controller.signal) });
    } finally {
      activeTutorRequests.current.delete(controller);
      finishLoading(controller);
    }
  }, [access, applyAnswerResult, availableModels, courseContentSession, effectiveDifficulty, failWith, finishLoading, heldNext, history, question, selectedModel, clearError, support]);

  const submitAnswer = useCallback(async (input: string | TutorSketch) => {
    if (!capabilities.canUseTutor || heldNext) return;
    clearError();
    const sketch = asTutorSketch(input);
    const validationError = getSubmitAnswerValidationError({
      question,
      code: sketch.code,
      answer,
      credential,
    });
    if (validationError) {
      fail(validationError);
      return;
    }
    await sendAnswer(sketch, answer.trim());
  }, [answer, capabilities, clearError, credential, fail, heldNext, question, sendAnswer]);

  const continueToNextQuestion = useCallback(() => {
    if (!heldNext) return;
    reportTutorGraphic(heldNext.question, { stage: "browser", outcome: "displayed" });
    reportTutorReviewAction(heldNext.question, "displayed");
    setQuestion(heldNext.question);
    setSupport(heldNext.support);
    setHeldNext(null);
  }, [heldNext]);

  /** Shows what a support action brought: its entry in the history and, after a skip, the next question or the end. */
  const applySupportResult = useCallback((result: TutorSupportResponse, { entry, next }: SupportOutcome) => {
    setCourseContentSession(result.courseContentSession ?? courseContentSession);
    if (result.focusProgress) setFocusProgress(result.focusProgress);
    setTranscript((current) => [...current, withEntryId(entry)]);
    if (next !== undefined) {
      setAnswer("");
      const bounded = next && boundTutorUmlResponse(next, []);
      if (bounded) bindTutorDiagnosticResponse(next, bounded);
      setQuestion(bounded);
      setCompleted(bounded === null);
    }
    setSupport(result.support ?? null);
  }, [courseContentSession]);

  const requestSupport = useCallback(async (action: TutorSupportAction, input: string | TutorSketch, repeatedActionId?: string, diagnosticTraceId?: string, graphicsProfile: typeof TUTOR_UML_PROFILE | null = umlProfile.current ?? null) => {
    if (!capabilities.canUseTutor || !question || !support || heldNext) return;
    clearError();
    const sketch = asTutorSketch(input);
    if (!credential.trim()) {
      fail("CREDENTIAL_REQUIRED");
      return;
    }
    const requestedModel = getRequestedModel(selectedModel, availableModels);
    const currentQuestion = question;
    const actionId = repeatedActionId
      ?? actionIdFor(pendingAction, `${support.questionHandle}|${action}|${support.clarifications}|${support.answerAttempts}|${sketchKey(sketch)}|${graphicsProfile ?? "legacy"}`);
    setIsLoading(true);
    setPendingRequest("support");
    const controller = new AbortController();
    activeTutorRequests.current.add(controller);
    loadingRequest.current = controller;
    try {
      // Loaded on the first support action only; it is not part of the page's start.
      const { sendTutorSupportAction, supportOutcome } = await import("@/lib/tutor-support-request");
      const result = await sendTutorSupportAction({
        ...sketchRequestFields(sketch),
        history,
        action,
        ...learnerRequestFields(access, requestedModel, effectiveDifficulty, graphicsProfile),
        ...getCourseContentRequest(courseContentSession, dialogCourseContent.current),
        ...aspectRequestFields(question, aspectFocusRef.current, refocusPending.current),
        ...supportBinding(support, actionId),
      }, controller.signal, getTutorFailure, diagnosticTraceId, graphicsProfile);
      if (!result || controller.signal.aborted) return;
      pendingAction.current = null;
      applySupportResult(result, supportOutcome(result, currentQuestion.question));
    } catch (requestError) {
      if (controller.signal.aborted || isAbortError(requestError)) return;
      failWith(requestError, { kind: "support", graphicsProfile, action, sketch, actionId, diagnosticTraceId: tutorRequestTrace(controller.signal) });
    } finally {
      refocusPending.current = false;
      activeTutorRequests.current.delete(controller);
      finishLoading(controller);
    }
  }, [access, applySupportResult, availableModels, capabilities, courseContentSession, credential, effectiveDifficulty, fail, failWith, finishLoading, heldNext, history, question, selectedModel, clearError, support]);

  const chooseAspect = useCallback((aspectId: string | null, sketch?: string | TutorSketch) => {
    chooseAspectFocus(aspectId);
    // "Automatik" and a choice made while the next question is held change the plan, not the open question.
    if (aspectId === null || sketch === undefined || !question || !support || heldNext || isLoading) return;
    refocusPending.current = true;
    void requestSupport("skip", sketch);
  }, [chooseAspectFocus, heldNext, isLoading, question, requestSupport, support]);

  const failedRequest = failure?.request;
  const retryFor = useCallback((current: string | TutorSketch): (() => void) | null => {
    if (!failedRequest) return null;
    if (failedRequest.kind === "models") return () => void loadModels(failedRequest.diagnosticTraceId);
    // A repeat sends what failed; after an edit that would be old code with a new draft, or the reverse.
    if (sketchKey(failedRequest.sketch) !== sketchKey(asTutorSketch(current))) return null;
    switch (failedRequest.kind) {
      case "question":
        return () => void requestQuestion(failedRequest.sketch, failedRequest.difficulty, failedRequest.diagnosticTraceId, failedRequest.graphicsProfile, failedRequest.aspectFocus);
      case "answer":
        if (answer.trim() !== failedRequest.answer) return null;
        return () => void sendAnswer(failedRequest.sketch, failedRequest.answer, failedRequest.actionId, failedRequest.diagnosticTraceId, failedRequest.graphicsProfile);
      case "support":
        return () => void requestSupport(failedRequest.action, failedRequest.sketch, failedRequest.actionId, failedRequest.diagnosticTraceId, failedRequest.graphicsProfile);
    }
  }, [answer, failedRequest, loadModels, requestQuestion, requestSupport, sendAnswer]);

  // The repeat waits for the render with `Automatic` selected, so that it sends no model (LearningQuestions 10.7).
  const automaticRetry = useRef<string | TutorSketch | null>(null);
  const retryWithAutomaticFor = useCallback((current: string | TutorSketch): (() => void) | null => {
    if (selectedModel === "auto" || !failedRequest || failedRequest.kind === "models") return null;
    if (!errorCode || !AUTOMATIC_WAY_OUT_CODES.has(errorCode) || !retryFor(current)) return null;
    return () => {
      automaticRetry.current = current;
      setSelectedModel("auto");
    };
  }, [errorCode, failedRequest, retryFor, selectedModel]);
  useEffect(() => {
    const current = automaticRetry.current;
    if (current === null || selectedModel !== "auto") return;
    automaticRetry.current = null;
    retryFor(current)?.();
  }, [retryFor, selectedModel]);

  const updateConfiguredDifficulty = useCallback((value: number) => {
    const nextDifficulty = clampTutorDifficulty(value);
    setConfiguredDifficulty(nextDifficulty);
    writeSetting(TUTOR_DIFFICULTY_SETTING, nextDifficulty);
    if (history.length === 0 && question === null) setEffectiveDifficulty(nextDifficulty);
  }, [history.length, question]);

  const { sessionRating, ratedAnswerCount } = useMemo(() => {
    const ratings = history.flatMap((turn) => turn.answerRating === undefined ? [] : [turn.answerRating]);
    if (ratings.length === 0) return { sessionRating: null, ratedAnswerCount: 0 };
    return {
      sessionRating: ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length,
      ratedAnswerCount: ratings.length,
    };
  }, [history]);

  // The review export names the shown average together with its count and window (LearningQuestions 12.7).
  useEffect(() => {
    reportTutorReviewRatingSummary({ average: sessionRating, count: ratedAnswerCount, window: `bis zu ${INPUT_LIMITS.tutor.maxHistoryEntries} Einträge der Modellhistorie` });
  }, [ratedAnswerCount, sessionRating]);

  return useMemo(() => ({
    capabilities,
    config,
    setProvider: chooseProvider,
    credential,
    setCredential: setTutorCredential,
    clearCredential,
    selectedModel,
    setSelectedModel: chooseModel,
    lastUsedModel,
    lastAnswerSubstitute,
    modelStatus,
    automaticPreview,
    recommendedModels,
    modelCheck,
    configuredDifficulty,
    effectiveDifficulty,
    setConfiguredDifficulty: updateConfiguredDifficulty,
    sessionRating,
    ratedAnswerCount,
    availableModels,
    modelsLoading,
    loadModels,
    question,
    focusProgress,
    aspectFocus,
    setAspectFocus: chooseAspect,
    startAspects,
    refreshStartAspects,
    history,
    transcript,
    support,
    completed,
    requestSupport,
    answer,
    setAnswer,
    submitAnswer,
    awaitingNext: heldNext !== null,
    continueToNextQuestion,
    resetDialog,
    isLoading,
    error,
    errorCode,
    failedRequest: failedRequest?.kind ?? null,
    retryFor,
    retryWithAutomaticFor,
    pendingRequest,
    generateQuestion,
  }), [
    transcript,
    support,
    completed,
    requestSupport,
    capabilities,
    config,
    chooseProvider,
    credential,
    clearCredential,
    error,
    errorCode,
    failedRequest,
    retryFor,
    heldNext,
    continueToNextQuestion,
    pendingRequest,
    generateQuestion,
    loadModels,
    isLoading,
    modelsLoading,
    question,
    focusProgress,
    aspectFocus,
    chooseAspect,
    startAspects,
    refreshStartAspects,
    history,
    answer,
    submitAnswer,
    resetDialog,
    chooseModel,
    selectedModel,
    setTutorCredential,
    availableModels,
    lastUsedModel,
    lastAnswerSubstitute,
    modelStatus,
    automaticPreview,
    recommendedModels,
    modelCheck,
    retryWithAutomaticFor,
    configuredDifficulty,
    effectiveDifficulty,
    updateConfiguredDifficulty,
    sessionRating,
    ratedAnswerCount,
  ]);
}
