import { beginTutorProviderAttempt, reportTutorDiagnostic, reportTutorMermaidField, reportTutorModel, reportTutorModelList, reportTutorReviewDraft } from "./tutor-diagnostics";
import { createHash } from "node:crypto";
import { z } from "@shared/zod";
import { MAX_TUTOR_MODELS, tutorDifficultySchema, tutorAnswerRatingSchema, tutorModelSchema, tutorResponseStyleSchema, type TutorContentResult, type TutorModelStatus } from "@shared/tutor";
import { config } from "../../config";
import {
  TutorProviderError,
  type LLMProvider,
  type LLMProviderRequest,
  type ProviderModelStatus,
  type ProviderQuestionResult,
  type ProviderStructuredResult,
  type StructuredLLMProvider,
  type StructuredLLMProviderRequest,
} from "./llm-provider";
import { CuratedModelSource } from "./curated-model-source";
import type { CuratedModelView } from "./curated-models";
import { kiconnectTemperatures, rememberSupportedTemperature, tutorTemperatureFor, type LearnedTemperatures } from "./model-profile";
import { KICONNECT_PROVIDER, type TutorProviderDefinition } from "./provider-definitions";
import { ModelCatalog, modelOutcomeOfError } from "./model-catalog";
import { usdPer100Requests } from "./model-price";
import { manualTutorModels } from "./model-preference";
import { readChatCompletionStream } from "./chat-completion-stream";

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

/**
 * Runs `operation` within the total timeout. With `firstTokenMs` a second, shorter window applies until the
 * operation calls `markFirstToken`: a streamed answer that sends nothing in time is a timeout (ADR 0012, P6).
 */
async function withProviderTimeout<T>(
  requestSignal: AbortSignal | undefined,
  operation: (signal: AbortSignal, markFirstToken: () => void) => Promise<T>,
  timeoutMs: number = config.tutor.timeoutMs,
  firstTokenMs?: number,
): Promise<T> {
  requestSignal?.throwIfAborted();
  const controller = new AbortController();
  let timedOut = false;
  const abortFromRequest = () => controller.abort(requestSignal?.reason);
  requestSignal?.addEventListener("abort", abortFromRequest, { once: true });
  const expire = () => {
    timedOut = true;
    controller.abort();
  };
  const timeout = globalThis.setTimeout(expire, timeoutMs);
  const firstToken = firstTokenMs !== undefined && firstTokenMs < timeoutMs ? globalThis.setTimeout(expire, firstTokenMs) : undefined;
  const markFirstToken = () => globalThis.clearTimeout(firstToken);

  try {
    const result = await operation(controller.signal, markFirstToken);
    requestSignal?.throwIfAborted();
    return result;
  } catch (error) {
    if (requestSignal?.aborted) throw requestSignal.reason ?? error;
    if (error instanceof TutorProviderError) throw error;
    if (timedOut || isAbortError(error)) throw new TutorProviderError("provider-timeout");
    throw new TutorProviderError("provider-unavailable");
  } finally {
    globalThis.clearTimeout(timeout);
    globalThis.clearTimeout(firstToken);
    requestSignal?.removeEventListener("abort", abortFromRequest);
  }
}

const completionChoicesSchema = z.array(z.object({
  message: z.object({
    content: z.unknown(),
  }),
})).check(z.minLength(1));

const completionSchema = z.object({
  model: z.optional(z.string().check(z.minLength(1))),
  choices: completionChoicesSchema,
});

const structuredCompletionSchema = z.object({
  model: z.optional(z.string().check(z.minLength(1))),
  choices: completionChoicesSchema,
});

/** One page of a model list; entries with an ID UnoSim cannot use are left out instead of failing the list. */
const modelsSchema = z.object({
  data: z.array(z.unknown()),
  has_more: z.optional(z.unknown()),
  last_id: z.optional(z.unknown()),
});
const listedModelSchema = z.object({ id: tutorModelSchema });
const MAX_MODEL_PAGES = 10;

interface ChatCompletionRequestBody {
  readonly model: string;
  readonly temperature: number;
  readonly messages: readonly [
    { readonly role: "system"; readonly content: string },
    { readonly role: "user"; readonly content: string },
  ];
  readonly response_format?: { readonly type: "json_object" };
  readonly stream?: true;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const seconds = Number.parseInt(value, 10);
  if (Number.isFinite(seconds) && seconds > 0) return seconds;
  const date = Date.parse(value);
  if (Number.isFinite(date)) return Math.max(1, Math.ceil((date - Date.now()) / 1_000));
  return undefined;
}

function providerErrorForStatus(status: number, retryAfter: number | undefined): TutorProviderError {
  if (status === 401 || status === 403) return new TutorProviderError("credential-invalid");
  if (status === 402) return new TutorProviderError("credit-exhausted");
  if (status === 404) return new TutorProviderError("model-unavailable");
  if (status === 429) return new TutorProviderError("rate-limited", retryAfter);
  if (status >= 500) return new TutorProviderError("provider-unavailable");
  // KI:connect passes the refusal of a request on as 400: an unsupported parameter or no chat model (checked 2026-12-20).
  if (status === 400 || status === 422) return new TutorProviderError("model-rejected-request");
  return new TutorProviderError("invalid-response");
}

const MAX_REJECTION_TEXT = 4_000;
const ONLY_DEFAULT = "only the default (";

/**
 * The temperature a refusal names as the only one the model supports, as in "Unsupported value: 'temperature'
 * does not support 0.2 with this model. Only the default (1) value is supported." (KI:connect, 2026-12-20).
 */
function supportedTemperatureOf(rejectionText: string): number | undefined {
  const text = rejectionText.slice(0, MAX_REJECTION_TEXT).toLowerCase();
  if (!text.includes("temperature")) return undefined;
  const start = text.indexOf(ONLY_DEFAULT);
  if (start < 0) return undefined;
  const valueStart = start + ONLY_DEFAULT.length;
  const end = text.indexOf(")", valueStart);
  const value = end < 0 ? "" : text.slice(valueStart, end).trim();
  if (!/^\d{1,2}(?:\.\d{1,3})?$/.test(value)) return undefined;
  const temperature = Number(value);
  return temperature <= 2 ? temperature : undefined;
}

/** The error a failed response stands for. Its text is only searched, never logged or passed on (LearningQuestions 12.4). */
async function responseFailure(response: Response, definition: TutorProviderDefinition): Promise<TutorProviderError> {
  const { status } = response;
  const { noCredit } = definition;
  const saysNoCredit = noCredit?.status === status;
  const text = status === 400 || saysNoCredit ? await response.text().catch(() => "") : "";
  if (saysNoCredit && text.slice(0, MAX_REJECTION_TEXT).toLowerCase().includes(noCredit.text)) return new TutorProviderError("credit-exhausted");
  if (status === 400) return new TutorProviderError("model-rejected-request", undefined, supportedTemperatureOf(text));
  return providerErrorForStatus(status, parseRetryAfter(response.headers.get("retry-after")));
}

function extractJsonContent(content: string): unknown {
  const trimmed = content.trim();
  const openingFence = trimmed.indexOf("```");
  const openingLineEnd = openingFence >= 0 ? trimmed.indexOf("\n", openingFence + 3) : -1;
  let openingLanguage = "";
  if (openingFence >= 0) {
    const openingEnd = openingLineEnd >= 0 ? openingLineEnd : trimmed.length;
    openingLanguage = trimmed.slice(openingFence + 3, openingEnd).trim();
  }
  let contentStart = openingFence + 3 + openingLanguage.length;
  if (openingLineEnd >= 0) contentStart = openingLineEnd + 1;
  const closingFence = openingFence >= 0 ? trimmed.indexOf("```", contentStart) : -1;
  const withoutFence = openingLanguage.toLowerCase() === "json" && closingFence >= 0
    ? trimmed.slice(contentStart, closingFence).trim()
    : trimmed;
  try {
    return JSON.parse(withoutFence);
  } catch {
    const start = withoutFence.indexOf("{");
    const end = withoutFence.lastIndexOf("}");
    if (start < 0 || end <= start) return withoutFence;
    try {
      return JSON.parse(withoutFence.slice(start, end + 1));
    } catch {
      return withoutFence;
    }
  }
}

function textContentFromMessage(content: unknown): string | undefined {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return undefined;
  const text = content.map((part) => {
    if (typeof part === "string") return part;
    if (typeof part === "object" && part !== null && "text" in part && typeof part.text === "string") {
      return part.text;
    }
    return "";
  }).join("").trim();
  return text || undefined;
}

function parseOptionalText(value: unknown, maxLength: number): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value.trim();
  return text.length > 0 && text.length <= maxLength ? text : undefined;
}

function candidateValue(candidate: Record<string, unknown>, key: string): unknown {
  return candidate[key];
}

function parseOptionalDifficulty(value: unknown): TutorContentResult["difficulty"] {
  const numericValue = typeof value === "string" ? Number(value.trim()) : value;
  return tutorDifficultySchema.safeParse(numericValue).success ? numericValue as number : undefined;
}

function parseOptionalAnswerRating(value: unknown): TutorContentResult["answerRating"] {
  const numericValue = typeof value === "string" ? Number(value.trim()) : value;
  return tutorAnswerRatingSchema.safeParse(numericValue).success ? numericValue as number : undefined;
}

function parseOptionalResponseStyle(value: unknown): TutorContentResult["responseStyle"] | undefined {
  return tutorResponseStyleSchema.safeParse(value).success ? value as TutorContentResult["responseStyle"] : undefined;
}

function parseTutorContentObject(candidate: Record<string, unknown>): TutorContentResult {
  const question = parseOptionalText(candidateValue(candidate, "question"), 2_000);
  if (!question) throw new TutorProviderError("invalid-response");
  const feedback = parseOptionalText(candidateValue(candidate, "feedback"), 1_000);
  const topic = parseOptionalText(candidateValue(candidate, "topic"), 120);
  reportTutorMermaidField(candidateValue(candidate, "mermaid"));
  const mermaid = parseOptionalText(candidateValue(candidate, "mermaid"), 12_000);
  const difficulty = parseOptionalDifficulty(candidateValue(candidate, "difficulty"));
  const answerRating = parseOptionalAnswerRating(candidateValue(candidate, "answerRating"));
  const responseStyle = parseOptionalResponseStyle(candidateValue(candidate, "responseStyle"));
  if (responseStyle === "philosophical" && answerRating !== undefined) {
    throw new TutorProviderError("invalid-response");
  }
  const commonResult = {
    question,
    ...(feedback ? { feedback } : {}),
    ...(topic ? { topic } : {}),
    ...(difficulty ? { difficulty } : {}),
    ...(mermaid ? { mermaid } : {}),
  };
  if (responseStyle === "philosophical") {
    return { ...commonResult, responseStyle: "philosophical" };
  }
  return {
    ...commonResult,
    responseStyle: "normal",
    ...(answerRating === undefined ? {} : { answerRating }),
  };
}

function parseTutorContent(content: string): TutorContentResult {
  const candidate = extractJsonContent(content);
  if (typeof candidate === "string") {
    const question = candidate.trim();
    if (!question || question.length > 2_000) throw new TutorProviderError("invalid-response");
    reportTutorMermaidField(undefined);
    return { question, responseStyle: "normal" };
  }
  if (typeof candidate !== "object" || candidate === null || !("question" in candidate)) {
    throw new TutorProviderError("invalid-response");
  }
  return parseTutorContentObject(candidate);
}

/** The normalized fields of a provider result for the review block; never the raw body. */
function reviewDraftOf(result: TutorContentResult) {
  return {
    responseStyle: result.responseStyle,
    question: result.question,
    ...(result.feedback ? { feedback: result.feedback } : {}),
    ...(result.responseStyle === "normal" && result.answerRating !== undefined ? { answerRating: result.answerRating } : {}),
    ...(result.topic ? { topic: result.topic } : {}),
    ...(result.difficulty ? { difficulty: result.difficulty } : {}),
    ...(result.mermaid ? { mermaid: result.mermaid } : {}),
  };
}

function parseProviderQuestion(body: unknown): ProviderQuestionResult {
  const parsed = completionSchema.safeParse(body);
  if (!parsed.success || !parsed.data.model) throw new TutorProviderError("invalid-response");
  const content = textContentFromMessage(parsed.data.choices[0].message.content);
  if (!content) throw new TutorProviderError("invalid-response");

  const candidate = extractJsonContent(content);
  return { model: parsed.data.model, result: parseTutorContent(content), ...(candidate && typeof candidate === "object" && "diagram" in candidate ? { diagramProposal: candidate.diagram } : {}) };
}

interface ListedModel {
  readonly id: string;
  /** Estimated cost, where the provider's list names prices (ADR 0014). */
  readonly usdPer100Requests?: number;
}

function modelPageOf(body: unknown, listsPrices = false): { readonly found: readonly ListedModel[]; readonly next?: string } {
  const parsed = modelsSchema.safeParse(body);
  if (!parsed.success) throw new TutorProviderError("model-unavailable");
  const { data, has_more: hasMore, last_id: lastId } = parsed.data;
  const found = data.flatMap((entry): readonly ListedModel[] => {
    const model = listedModelSchema.safeParse(entry);
    if (!model.success) return [];
    const cost = listsPrices ? usdPer100Requests(entry) : undefined;
    return [{ id: model.data.id, ...(cost === undefined ? {} : { usdPer100Requests: cost }) }];
  });
  return hasMore === true && typeof lastId === "string" ? { found, next: lastId } : { found };
}

/** How long a model list is reused; it is kept per credential, under the SHA-256 of the key and never the key itself. */
const MODEL_LIST_TTL_MS = 60_000;
const MODEL_LIST_MAX_ENTRIES = 256;

class ModelListCache {
  private readonly entries = new Map<string, { readonly models: readonly string[]; readonly expiresAt: number }>();

  constructor(private readonly now: () => number = Date.now) {}

  private static keyOf(credential: string): string {
    return createHash("sha256").update(credential).digest("hex");
  }

  get(credential: string): readonly string[] | undefined {
    const key = ModelListCache.keyOf(credential);
    const entry = this.entries.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= this.now()) {
      this.entries.delete(key);
      return undefined;
    }
    return entry.models;
  }

  set(credential: string, models: readonly string[]): void {
    const key = ModelListCache.keyOf(credential);
    this.entries.delete(key);
    this.entries.set(key, { models, expiresAt: this.now() + MODEL_LIST_TTL_MS });
    while (this.entries.size > MODEL_LIST_MAX_ENTRIES) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }
}

/** At most this many other models `Automatic` tries after a failed one (LearningQuestions 7.3, ADR 0012). */
/** Where the provider tells the operator about approved models; `info` reports the recovery when present. */
interface ApprovalLogger {
  warn(message: string): void;
  info?(message: string): void;
}

const MAX_MODEL_SWITCHES = 2;
/** A further model is tried only while at least this much of the request's time budget is left. */
const MIN_SWITCH_BUDGET_MS = 5_000;
/** Failures that say the model, not the key or the learner, is the problem; only they lead to another model. */
const SWITCHING_KINDS: ReadonlySet<string> = new Set(["provider-timeout", "provider-unavailable", "model-rejected-request", "model-unavailable"]);

/** Marks an answer of a model without a subject check as a substitute (ADR 0012, E1; ADR 0013, point 10). */
function withSubstitute(answer: ProviderQuestionResult, substitute: boolean): ProviderQuestionResult {
  return substitute ? { ...answer, substitute: true } : answer;
}

/** What is known about the models of one provider; nothing of it applies to another provider (ADR 0013). */
interface ProviderScope {
  readonly definition: TutorProviderDefinition;
  readonly temperatures: LearnedTemperatures;
}

const KICONNECT_SCOPE: ProviderScope = { definition: KICONNECT_PROVIDER, temperatures: kiconnectTemperatures };

/** The client of an OpenAI-compatible provider: KI:connect unless a scope names another one (ADR 0013). */
export class KiconnectProvider implements LLMProvider, StructuredLLMProvider {
  private readonly modelLists = new ModelListCache();
  /** The estimated cost of each model in the last fetched list; prices are the same for every key. */
  private costs: ReadonlyMap<string, number> = new Map();

  /**
   * Without a catalog the provider learns on its own; the server passes the shared, persisted one. Without a
   * curated source the approval list is the operator pin or the built-in default (ADR 0012, point 2).
   */
  /** What the operator last read in the log about approved models: the substitute in use, "none", or nothing. */
  private approvedGap: string | undefined;

  constructor(
    private readonly catalog: ModelCatalog = new ModelCatalog(),
    private readonly curated: CuratedModelView = new CuratedModelSource(),
    private readonly logger?: ApprovalLogger,
    private readonly scope: ProviderScope = KICONNECT_SCOPE,
  ) {}

  async listModels(credential: string, signal?: AbortSignal): Promise<readonly string[]> {
    const cached = this.modelLists.get(credential);
    if (cached) {
      // The diagnostics of each request name the models the provider listed for it, also when the list is reused.
      reportTutorModelList(cached);
      return cached;
    }
    return withProviderTimeout(signal, async (providerSignal) => {
      const { keyCheckPath, notForChat } = this.scope.definition;
      if (keyCheckPath) await this.readAccountResource(keyCheckPath, credential, providerSignal);
      const listed = await this.readModelPages(credential, providerSignal);
      const models = [...new Set(listed.map(({ id }) => id))].filter((model) => !notForChat?.test(model)).slice(0, MAX_TUTOR_MODELS);
      if (models.length === 0) throw new TutorProviderError("model-unavailable");
      this.modelLists.set(credential, models);
      this.costs = new Map(listed.flatMap(({ id, usdPer100Requests: cost }) => cost === undefined ? [] : [[id, cost] as const]));
      reportTutorModelList(models);
      this.reportApprovedModels(models);
      return models;
    });
  }

  /** Every request to the provider: the key goes to its own address only, so a redirect is an error (ADR 0013). */
  private send(path: string, credential: string, init: RequestInit & { readonly signal: AbortSignal }): Promise<Response> {
    return fetch(`${this.scope.definition.baseUrl}${path}`, {
      ...init,
      redirect: "error",
      headers: { ...init.headers, Authorization: `Bearer ${credential}` },
    });
  }

  /** Reads a resource that depends on nothing but the key, so a refusal is about the key. */
  private async readAccountResource(path: string, credential: string, signal: AbortSignal): Promise<unknown> {
    const { definition } = this.scope;
    const response = await this.send(path, credential, { signal });
    if (response.status === 400 && definition.invalidKeyIsBadRequest) throw new TutorProviderError("credential-invalid");
    if (!response.ok) throw await responseFailure(response, definition);
    return response.json().catch(() => null);
  }

  /** The usable models of the whole list, page by page where the provider sends pages. */
  private async readModelPages(credential: string, signal: AbortSignal): Promise<readonly ListedModel[]> {
    const { modelPageSize, listsPrices } = this.scope.definition;
    if (modelPageSize === undefined) return modelPageOf(await this.readAccountResource("/models", credential, signal), listsPrices).found;
    const models: ListedModel[] = [];
    let after: string | undefined;
    for (let page = 0; page < MAX_MODEL_PAGES; page++) {
      const query = new URLSearchParams({ limit: String(modelPageSize), ...(after === undefined ? {} : { after_id: after }) });
      const { found, next } = modelPageOf(await this.readAccountResource(`/models?${query}`, credential, signal), listsPrices);
      models.push(...found);
      if (next === undefined || next === after) break;
      after = next;
    }
    return models;
  }

  /**
   * Tells the operator once when a fresh provider list holds none of the approved models, and once when one is
   * back (ADR 0012, P5). The server has no key of its own, so this runs whenever a learner's list is fetched.
   */
  private reportApprovedModels(listed: readonly string[]): void {
    if (!this.curated.current().entries.some(({ tier }) => tier === "approved")) return; // Automatic off, or warned by the source.
    const allowed = this.curated.automaticModels(listed);
    const gap = allowed.some(({ tier }) => tier === "approved") ? undefined : (allowed[0]?.model ?? "none");
    if (gap === this.approvedGap) return;
    this.approvedGap = gap;
    if (gap === undefined) {
      this.logger?.info?.("[Tutor] The provider offers an approved model for Automatic again");
      return;
    }
    const effect = gap === "none" ? "Automatic is unavailable, a manual choice still works" : `Automatic uses the substitute ${gap}`;
    this.logger?.warn(`[Tutor] The provider offers none of the approved models; ${effect}. Check with npm run tutor:probe.`);
  }

  /**
   * A learning question from the requested model. For `Automatic` a model that fails for a reason of its own
   * (timeout, provider error, refusal, not found) is skipped for the next approved one, at most twice and
   * within twice the provider timeout; a manual choice is never switched (LearningQuestions 7.3, ADR 0012).
   */
  async generateLearningQuestion(
    request: LLMProviderRequest,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ProviderQuestionResult> {
    const identity = this.catalog.identityOf(credential);
    if (request.model !== "auto") return this.askModel(request, request.model, credential, identity, config.tutor.timeoutMs, signal);
    const { candidates, substitutes } = await this.automaticCandidates(credential, identity, signal);
    const deadline = Date.now() + config.tutor.timeoutMs * MAX_MODEL_SWITCHES;
    let lastError: unknown = new TutorProviderError("auto-model-unavailable");
    for (const [index, model] of candidates.slice(0, MAX_MODEL_SWITCHES + 1).entries()) {
      const budget = deadline - Date.now();
      if (index > 0) {
        if (budget < MIN_SWITCH_BUDGET_MS) break;
        reportTutorDiagnostic({ origin: "provider", stage: "provider", outcome: "replayed", reason: "model-switched" });
      }
      // No approved model is available: a curated fallback or checked model stands in (E1).
      if (substitutes.has(model)) reportTutorDiagnostic({ origin: "provider", stage: "provider", outcome: "accepted", reason: "model-fallback" });
      try {
        return withSubstitute(await this.askModel(request, model, credential, identity, Math.min(config.tutor.timeoutMs, budget), signal), substitutes.has(model));
      } catch (error) {
        lastError = error;
        if (signal?.aborted || !(error instanceof TutorProviderError) || !SWITCHING_KINDS.has(error.kind)) throw error;
      }
    }
    throw lastError;
  }

  /**
   * The curated role and learned health of each model offered for a manual choice, and the model `Automatic`
   * would ask next for this credential; it reads the given list and asks no provider (ADR 0012, P4).
   */
  modelStatus(listed: readonly string[], credential: string): ProviderModelStatus {
    const identity = this.catalog.identityOf(credential);
    const allowed = this.curated.automaticModels(listed);
    const roleOf = new Map(allowed.map(({ model, tier }) => [model, tier] as const));
    const recommendable = this.curated.current().entries.filter(({ recommend }) => recommend);
    const [next] = allowed.length > 0 ? this.catalog.automaticCandidates(allowed.map(({ model }) => model), identity) : [];
    return {
      models: manualTutorModels(listed).map((model) => ({
        model,
        role: roleOf.get(model) ?? "other",
        health: this.catalog.healthOf(model, identity),
        ...this.costOf(model),
      })),
      automatic: { model: next ?? null, substitute: next !== undefined && roleOf.get(next) !== "approved" },
      ...(recommendable.length > 0 ? { recommendable } : {}),
    };
  }

  private costOf(model: string): Pick<TutorModelStatus, "usdPer100Requests"> {
    const cost = this.costs.get(model);
    return cost === undefined ? {} : { usdPer100Requests: cost };
  }

  private async askModel(
    request: LLMProviderRequest,
    model: string,
    credential: string,
    identity: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<ProviderQuestionResult> {
    request.onModelSelected?.(model);
    beginTutorProviderAttempt();
    reportTutorModel(model);
    this.catalog.beginAttempt(model, identity, timeoutMs);
    const startedAt = Date.now();
    try {
      const body = await this.requestTutorCompletion(model, [
        { role: "system", content: request.systemPrompt },
        { role: "user", content: request.userPrompt },
      ], credential, timeoutMs, signal);
      const result = parseProviderQuestion(body);
      this.catalog.record(model, "success", identity, Date.now() - startedAt);
      reportTutorModel(model, result.model);
      reportTutorReviewDraft(reviewDraftOf(result.result));
      return result;
    } catch (error) {
      this.recordFailure(model, identity, error, signal);
      reportTutorDiagnostic({ origin: "provider", stage: "provider", outcome: "failed", reason: error instanceof TutorProviderError ? error.kind : "provider-unavailable" });
      reportTutorDiagnostic({ origin: "provider", stage: "parsing", outcome: "unavailable" });
      throw error;
    }
  }

  /** Counts a failure that says something about the model; aborts, key and rate-limit errors do not count. */
  private recordFailure(model: string, identity: string, error: unknown, signal?: AbortSignal): void {
    if (signal?.aborted || !(error instanceof TutorProviderError)) return;
    const outcome = modelOutcomeOfError(error.kind);
    if (outcome === undefined) return;
    this.catalog.record(model, outcome, identity);
    if (this.catalog.healthOf(model, identity) === "cooling-down") {
      reportTutorDiagnostic({ origin: "provider", stage: "provider", outcome: "skipped", reason: "model-cooling-down" });
    }
  }

  async generateStructuredResponse(
    request: StructuredLLMProviderRequest,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ProviderStructuredResult> {
    const body = await this.requestChatCompletion({
      model: request.model,
      temperature: request.temperature,
      messages: [
        { role: "system", content: request.systemPrompt },
        { role: "user", content: request.userPrompt },
      ],
      response_format: { type: "json_object" },
    }, credential, signal);

    const parsed = structuredCompletionSchema.safeParse(body);
    if (!parsed.success) throw new TutorProviderError("invalid-response");

    const content = textContentFromMessage(parsed.data.choices[0].message.content);
    if (!content) throw new TutorProviderError("invalid-response");

    let result: unknown;
    try {
      result = JSON.parse(content);
    } catch {
      throw new TutorProviderError("invalid-response");
    }

    return { model: parsed.data.model, result };
  }

  /**
   * A Tutor completion at the model's profile temperature. When the provider refuses it and names the only
   * temperature the model supports, the request is sent once more with that value, and the profile keeps it
   * for the model (LearningQuestions 7.3). Any other refusal is passed on as it is.
   */
  private async requestTutorCompletion(
    model: string,
    messages: ChatCompletionRequestBody["messages"],
    credential: string,
    timeoutMs: number,
    signal?: AbortSignal,
  ): Promise<unknown> {
    const temperature = tutorTemperatureFor(model, this.curated.temperatureFor(model), this.scope.temperatures);
    try {
      return await this.requestChatCompletion({ model, temperature, messages, stream: true }, credential, signal, timeoutMs);
    } catch (error) {
      const supported = error instanceof TutorProviderError ? error.supportedTemperature : undefined;
      if (supported === undefined || supported === temperature) throw error;
      rememberSupportedTemperature(model, supported, this.scope.temperatures);
      reportTutorDiagnostic({ origin: "provider", stage: "provider", outcome: "replayed", reason: "temperature-adjusted" });
      return this.requestChatCompletion({ model, temperature: supported, messages, stream: true }, credential, signal, timeoutMs);
    }
  }

  /**
   * One chat completion. A streamed request (`stream: true`, Tutor questions) is read event by event under the
   * first-token deadline; a provider that answers with plain JSON instead is read as before (ADR 0012, P6).
   */
  private async requestChatCompletion(
    requestBody: ChatCompletionRequestBody,
    credential: string,
    signal?: AbortSignal,
    timeoutMs?: number,
  ): Promise<unknown> {
    const streamed = requestBody.stream === true;
    const { definition } = this.scope;
    const { temperature, ...withoutTemperature } = requestBody;
    const sentBody = definition.omitTemperature ? withoutTemperature : { ...withoutTemperature, temperature };
    return withProviderTimeout(signal, async (providerSignal, markFirstToken) => {
      const response = await this.send("/chat/completions", credential, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(sentBody),
        signal: providerSignal,
      });
      if (!response.ok) throw await responseFailure(response, definition);
      if (streamed && response.body && response.headers.get("content-type")?.includes("text/event-stream")) {
        return await readChatCompletionStream(response.body, markFirstToken);
      }
      markFirstToken();
      return await response.json().catch(() => null);
    }, timeoutMs, streamed ? config.tutor.firstTokenMs : undefined);
  }

  /**
   * The approved, then the fallback and then the checked models the provider offers, without those cooling down; at least one,
   * or `auto-model-unavailable`. Any other model is never chosen automatically (LearningQuestions 7.3).
   */
  private async automaticCandidates(
    credential: string,
    identity: string,
    signal?: AbortSignal,
  ): Promise<{ readonly candidates: readonly string[]; readonly substitutes: ReadonlySet<string> }> {
    const allowed = this.curated.automaticModels(await this.listModels(credential, signal));
    if (allowed.length === 0) throw new TutorProviderError("auto-model-unavailable");
    return {
      candidates: this.catalog.automaticCandidates(allowed.map(({ model }) => model), identity),
      substitutes: new Set(allowed.filter(({ tier }) => tier !== "approved").map(({ model }) => model)),
    };
  }
}
