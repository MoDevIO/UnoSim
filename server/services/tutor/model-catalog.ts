import { createHash, randomBytes } from "node:crypto";

/**
 * The learned technical facts about Tutor models (ADR 0012, LearningQuestions 7.3): how requests to each model
 * ended, and which models are cooling down after repeated failures. Only facts about the model are learned;
 * whether a model asks good learning questions is decided by people (TUT-07) and never learned from traffic.
 *
 * A cool-down applies at once to the identity (credential) whose requests failed, and to everyone only when
 * failures come from at least two identities, so one broken or hostile key cannot switch a model off for
 * other learners. Identities are salted hashes that live only in this process: never written, logged or sent.
 */

/** How a Tutor request to a model ended, as far as it says something about the model itself. */
export type ModelOutcome = "success" | "timeout" | "provider-error" | "invalid-response" | "rejected" | "not-found";

const FAILURE_OUTCOMES: readonly ModelOutcome[] = ["timeout", "provider-error", "invalid-response", "rejected", "not-found"];
const OUTCOMES: readonly ModelOutcome[] = ["success", ...FAILURE_OUTCOMES];

/** Consecutive failures that start a cool-down. */
export const FAILURES_BEFORE_COOL_DOWN = 2;
/** The cool-down after the first, second and any further failed round, in milliseconds. */
export const COOL_DOWN_STEPS_MS: readonly number[] = [5 * 60_000, 15 * 60_000, 60 * 60_000];
/** Distinct identities whose failures are needed before a cool-down applies to everyone. */
export const IDENTITIES_FOR_GLOBAL_COOL_DOWN = 2;
/** The window of the outcome counts. */
export const OUTCOME_WINDOW_MS = 24 * 60 * 60_000;

const MAX_MODELS = 128;
const MAX_IDENTITIES = 512;
const MAX_LATENCIES = 20;
const MAX_MODEL_ID_LENGTH = 128;

type OutcomeCounts = Record<ModelOutcome, number>;

interface CoolDown {
  failures: number;
  level: number;
  until?: number;
  /** End of the single test request that may run after a cool-down; others skip the model meanwhile. */
  probeUntil?: number;
}

interface ModelFacts extends CoolDown {
  windowStartedAt: number;
  counts: OutcomeCounts;
  latenciesMs: number[];
  /** Identities that failed since the last success; in memory only. */
  failingIdentities: Set<string>;
}

/** The persisted form: model facts without any identity. */
export interface ModelCatalogSnapshot {
  readonly version: 1;
  readonly savedAt: number;
  readonly models: Readonly<Record<string, {
    readonly windowStartedAt: number;
    readonly counts: Readonly<Partial<OutcomeCounts>>;
    readonly latenciesMs: readonly number[];
    readonly failures: number;
    readonly level: number;
    readonly until?: number;
  }>>;
}

/** What the catalog says about one model right now. */
export type ModelHealth = "healthy" | "cooling-down" | "probing";

function emptyCounts(): OutcomeCounts {
  return { success: 0, timeout: 0, "provider-error": 0, "invalid-response": 0, rejected: 0, "not-found": 0 };
}

function isCount(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

/** Keeps a bounded map in insertion order and drops the oldest entry when it grows too large. */
function touch<K, V>(map: Map<K, V>, key: K, value: V, max: number): V {
  map.delete(key);
  map.set(key, value);
  while (map.size > max) {
    const oldest = map.keys().next().value;
    if (oldest === undefined) break;
    map.delete(oldest);
  }
  return value;
}

export class ModelCatalog {
  private readonly models = new Map<string, ModelFacts>();
  private readonly identityCoolDowns = new Map<string, Map<string, CoolDown>>();
  private readonly salt = randomBytes(16);

  constructor(private readonly now: () => number = Date.now) {}

  /** The in-memory identity of a credential: a salted hash, valid only for this process. */
  identityOf(credential: string): string {
    return createHash("sha256").update(this.salt).update(credential).digest("hex");
  }

  /**
   * The candidates for `Automatic`, in the given (approved) order, without the models cooling down for everyone
   * or for this identity, and without a model whose single test request is still running. When that leaves
   * nothing, the given order is returned as it is: a cool-down alone never leaves `Automatic` without a model.
   */
  automaticCandidates(ordered: readonly string[], identity: string): readonly string[] {
    const available = ordered.filter((model) => this.healthOf(model, identity) !== "cooling-down"
      && !this.probeRunning(model, identity));
    return available.length > 0 ? available : ordered;
  }

  /** The health of a model for an identity: cooling down if it cools down for everyone or for this identity. */
  healthOf(model: string, identity?: string): ModelHealth {
    const now = this.now();
    const states = [this.models.get(model), identity === undefined ? undefined : this.identityCoolDowns.get(identity)?.get(model)];
    if (states.some((state) => state?.until !== undefined && state.until > now)) return "cooling-down";
    if (states.some((state) => state !== undefined && state.level > 0)) return "probing";
    return "healthy";
  }

  /** Marks the start of a request to a model; after a cool-down it is the single test request. */
  beginAttempt(model: string, identity: string, budgetMs: number): void {
    const now = this.now();
    for (const state of [this.models.get(model), this.identityCoolDowns.get(identity)?.get(model)]) {
      if (state && state.level > 0 && (state.until === undefined || state.until <= now)) state.probeUntil = now + budgetMs;
    }
  }

  /** Records how a request to a model ended. */
  record(model: string, outcome: ModelOutcome, identity: string, latencyMs?: number): void {
    if (model.length === 0 || model.length > MAX_MODEL_ID_LENGTH) return;
    const now = this.now();
    const facts = this.factsOf(model, now);
    facts.counts[outcome]++;
    if (outcome === "success") {
      if (latencyMs !== undefined && Number.isFinite(latencyMs) && latencyMs >= 0) {
        facts.latenciesMs.push(Math.round(latencyMs));
        if (facts.latenciesMs.length > MAX_LATENCIES) facts.latenciesMs.shift();
      }
      ModelCatalog.recover(facts);
      facts.failingIdentities.clear();
      this.identityCoolDowns.get(identity)?.delete(model);
      return;
    }
    facts.failingIdentities.add(identity);
    const own = this.identityCoolDownOf(identity, model);
    ModelCatalog.fail(own, now);
    if (facts.failingIdentities.size >= IDENTITIES_FOR_GLOBAL_COOL_DOWN) {
      ModelCatalog.fail(facts, now);
    } else {
      // One identity alone never cools a model down for everyone, also not in its test request.
      facts.failures++;
      delete facts.probeUntil;
    }
  }

  /** The persisted form; it holds no identity. */
  toSnapshot(): ModelCatalogSnapshot {
    const models: Record<string, ModelCatalogSnapshot["models"][string]> = {};
    for (const [model, facts] of this.models) {
      models[model] = {
        windowStartedAt: facts.windowStartedAt,
        counts: { ...facts.counts },
        latenciesMs: [...facts.latenciesMs],
        failures: facts.failures,
        level: facts.level,
        ...(facts.until === undefined ? {} : { until: facts.until }),
      };
    }
    return { version: 1, savedAt: this.now(), models };
  }

  /**
   * Takes over the facts of a snapshot: entries whose window has ended are dropped, an expired cool-down is
   * kept only as its level (the next failure cools down longer). Anything malformed is ignored.
   */
  restore(snapshot: unknown): void {
    if (typeof snapshot !== "object" || snapshot === null) return;
    const { version, models } = snapshot as { version?: unknown; models?: unknown };
    if (version !== 1 || typeof models !== "object" || models === null) return;
    const now = this.now();
    for (const [model, value] of Object.entries(models).slice(0, MAX_MODELS)) {
      const facts = ModelCatalog.parseFacts(model, value, now);
      if (facts) touch(this.models, model, facts, MAX_MODELS);
    }
  }

  private static parseFacts(model: string, value: unknown, now: number): ModelFacts | undefined {
    if (model.length === 0 || model.length > MAX_MODEL_ID_LENGTH || typeof value !== "object" || value === null) return undefined;
    const entry = value as Record<string, unknown>;
    if (!isTime(entry.windowStartedAt) || entry.windowStartedAt + OUTCOME_WINDOW_MS <= now || entry.windowStartedAt > now) return undefined;
    if (!isCount(entry.failures) || !isCount(entry.level) || entry.level > COOL_DOWN_STEPS_MS.length) return undefined;
    const counts = emptyCounts();
    const storedCounts = typeof entry.counts === "object" && entry.counts !== null ? entry.counts as Record<string, unknown> : {};
    for (const outcome of OUTCOMES) {
      const count = storedCounts[outcome];
      if (isCount(count)) counts[outcome] = count;
    }
    const latenciesMs = Array.isArray(entry.latenciesMs) ? entry.latenciesMs.filter(isCount).slice(-MAX_LATENCIES) : [];
    const until = isTime(entry.until) && entry.until > now ? entry.until : undefined;
    return {
      windowStartedAt: entry.windowStartedAt,
      counts,
      latenciesMs,
      failures: entry.failures,
      level: entry.level,
      ...(until === undefined ? {} : { until }),
      failingIdentities: new Set(),
    };
  }

  private factsOf(model: string, now: number): ModelFacts {
    const existing = this.models.get(model);
    if (existing && existing.windowStartedAt + OUTCOME_WINDOW_MS > now) return touch(this.models, model, existing, MAX_MODELS);
    // A new window keeps the cool-down state; only the counts start again.
    return touch(this.models, model, {
      windowStartedAt: now,
      counts: emptyCounts(),
      latenciesMs: [],
      failures: existing?.failures ?? 0,
      level: existing?.level ?? 0,
      ...(existing?.until === undefined ? {} : { until: existing.until }),
      failingIdentities: existing?.failingIdentities ?? new Set(),
    }, MAX_MODELS);
  }

  private identityCoolDownOf(identity: string, model: string): CoolDown {
    const models = this.identityCoolDowns.get(identity) ?? new Map<string, CoolDown>();
    touch(this.identityCoolDowns, identity, models, MAX_IDENTITIES);
    return models.get(model) ?? touch(models, model, { failures: 0, level: 0 }, MAX_MODELS);
  }

  private probeRunning(model: string, identity: string): boolean {
    const now = this.now();
    return [this.models.get(model), this.identityCoolDowns.get(identity)?.get(model)]
      .some((state) => state?.probeUntil !== undefined && state.probeUntil > now);
  }

  /** A failure: a failed test request after a cool-down, or the n-th failure in a row, starts the next cool-down. */
  private static fail(state: CoolDown, now: number): void {
    const probing = state.level > 0;
    state.failures++;
    delete state.probeUntil;
    if (!probing && state.failures < FAILURES_BEFORE_COOL_DOWN) return;
    const step = COOL_DOWN_STEPS_MS[Math.min(state.level, COOL_DOWN_STEPS_MS.length - 1)];
    state.level = Math.min(state.level + 1, COOL_DOWN_STEPS_MS.length);
    state.until = now + step;
    state.failures = 0;
  }

  private static recover(state: CoolDown): void {
    state.failures = 0;
    state.level = 0;
    delete state.until;
    delete state.probeUntil;
  }
}

/** Maps a provider error kind to what it says about the model; `undefined` means it says nothing about it. */
export function modelOutcomeOfError(kind: string): ModelOutcome | undefined {
  switch (kind) {
    case "provider-timeout": return "timeout";
    case "provider-unavailable": return "provider-error";
    case "invalid-response": return "invalid-response";
    case "model-rejected-request": return "rejected";
    case "model-unavailable": return "not-found";
    default: return undefined;
  }
}
