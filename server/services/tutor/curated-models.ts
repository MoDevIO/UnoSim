import { z } from "@shared/zod";
import { boundedArray } from "@shared/bounded-array";
import { MAX_TUTOR_RECOMMENDATIONS, TUTOR_MODEL_HINTS } from "@shared/tutor";
import { DEFAULT_TUTOR_PROVIDER, TUTOR_PROVIDER_IDS, type TutorProviderId } from "@shared/tutor-providers";
import { manualTutorModels, NON_CHAT_MODEL } from "./model-preference";

/**
 * Curated base data of the Tutor model catalog (ADR 0012, layer 1): which models `Automatic` may use, in which
 * order and tier, as decided by a person after the TUT-07 live comparison. It comes from the operator pin
 * `UNOSIM_TUTOR_AUTO_MODELS`, from `tutor/models.yaml` of the server's default examples source, or from the
 * built-in defaults, in this order of precedence (LearningQuestions 7.3). For the other providers only
 * `tutor/models.yaml` counts (ADR 0014).
 */

type CuratedTier = "approved" | "fallback" | "excluded";
/**
 * `approved` models serve `Automatic`; `fallback` models only when no approved one is available (E1), and models
 * that passed the learners' check only after those (ADR 0013, point 10). Both of the latter are substitutes.
 */
type AutomaticModelTier = Exclude<CuratedTier, "excluded"> | "checked";

export interface CuratedModelEntry {
  /** An exact model ID, or a pattern in which `*` matches any characters (E2). */
  readonly model: string;
  readonly tier: CuratedTier;
  /** A temperature a person checked for this model; a temperature the provider names at run time wins. */
  readonly temperature?: number;
  /** A person recommends this model to learners (ADR 0014); only with an exact ID and never when excluded. */
  readonly recommend?: CuratedRecommendation;
}

type CuratedRecommendation = z.infer<typeof recommendationSchema>;

export type CuratedModelOrigin = "environment" | "examples" | "built-in";

export interface CuratedModels {
  readonly origin: CuratedModelOrigin;
  readonly entries: readonly CuratedModelEntry[];
}

/** What a revision of an examples repository says about `tutor/models.yaml`. */
export type TutorModelsCapability =
  | { readonly status: "absent" }
  | { readonly status: "invalid"; readonly reason: string }
  | {
    readonly status: "valid";
    /** The entries for KI:connect. */
    readonly entries: readonly CuratedModelEntry[];
    /** The entries for each other provider the file names (schema version 2, ADR 0014). */
    readonly otherProviders?: ReadonlyMap<TutorProviderId, readonly CuratedModelEntry[]>;
  };

export interface AutomaticModel {
  readonly model: string;
  readonly tier: AutomaticModelTier;
}

/** What the provider client asks about the curated data. */
export interface CuratedModelView {
  current(): CuratedModels;
  /** The models `Automatic` may use from the provider list, in order and with their tier. */
  automaticModels(listed: readonly string[]): readonly AutomaticModel[];
  temperatureFor(model: string): number | undefined;
}

/** For a provider without curated data: nobody approved a model there (ADR 0013). */
export const NO_CURATED_MODELS: CuratedModelView = {
  current: () => ({ origin: "built-in", entries: [] }),
  automaticModels: () => [],
  temperatureFor: () => undefined,
};

/**
 * Adds the models that passed the check on this instance after the curated ones, in the provider's order
 * (ADR 0013, point 10). A person's decision stays in force: an excluded model is never added, and an operator
 * pin, also an empty one, replaces the whole order.
 */
export function withCheckedModels(curated: CuratedModelView, passedCheck: (model: string) => boolean): CuratedModelView {
  return {
    current: () => curated.current(),
    temperatureFor: (model) => curated.temperatureFor(model),
    automaticModels: (listed) => {
      const decided = curated.automaticModels(listed);
      const inForce = curated.current();
      if (inForce.origin === "environment") return decided;
      const known = new Set(decided.map(({ model }) => model));
      const checked = manualTutorModels(listed)
        .filter((model) => !known.has(model) && curatedTierOf(model, inForce) !== "excluded" && passedCheck(model));
      return [...decided, ...checked.map((model) => ({ model, tier: "checked" as const }))];
    },
  };
}

const MAX_CURATED_MODELS = 64;
/** An exact ID as in `tutorModelSchema`, or a pattern that adds `*`; the first character is never `*`. */
const MODEL_RULE = /^[A-Za-z0-9][A-Za-z0-9._:/*-]{0,127}$/;

/** The name and hint the settings show; the UI translates the hint, so the file supplies no other text. */
const recommendationSchema = z.strictObject({
  name: z.string().check(z.regex(/^[^\p{C}\p{Z}](?:[^\p{C}]{0,58}[^\p{C}\p{Z}])?$/u)),
  hint: z.optional(z.enum(TUTOR_MODEL_HINTS)),
});

const curatedModelEntryFields = {
  model: z.string().check(z.regex(MODEL_RULE)),
  tier: z.enum(["approved", "fallback", "excluded"]),
  temperature: z.optional(z.number().check(z.gte(0), z.lte(2))),
  /** The TUT-07 check that justifies the entry; required for an approval. */
  check: z.optional(z.strictObject({
    date: z.string().check(z.regex(/^\d{4}-\d{2}-\d{2}$/)),
    reference: z.string().check(z.minLength(1), z.maxLength(256)),
  })),
};
const providerModelsSchema = z.optional(boundedArray(
  z.strictObject({ ...curatedModelEntryFields, recommend: z.optional(recommendationSchema) }),
  MAX_CURATED_MODELS,
));
type FileEntry = NonNullable<z.infer<typeof providerModelsSchema>>[number];

/** The schema of `tutor/models.yaml` (CourseContent SSOT); version 1 describes KI:connect only. */
const curatedModelsFileSchema = z.discriminatedUnion("schemaVersion", [
  z.strictObject({
    schemaVersion: z.literal(1),
    models: boundedArray(z.strictObject(curatedModelEntryFields), MAX_CURATED_MODELS),
  }),
  z.strictObject({
    schemaVersion: z.literal(2),
    providers: z.strictObject({
      kiconnect: providerModelsSchema,
      openai: providerModelsSchema,
      gemini: providerModelsSchema,
      anthropic: providerModelsSchema,
      mistral: providerModelsSchema,
      openrouter: providerModelsSchema,
    } satisfies Record<TutorProviderId, typeof providerModelsSchema>),
  }),
]);

/** Parses a decoded `tutor/models.yaml`; throws when the schema or the rules of ADR 0012 and ADR 0014 are not met. */
export function parseTutorModels(input: unknown): Extract<TutorModelsCapability, { status: "valid" }> {
  const parsed = curatedModelsFileSchema.safeParse(input);
  if (!parsed.success) throw new Error("Tutor models file is invalid");
  if (parsed.data.schemaVersion === 1) return { status: "valid", entries: curatedEntries(parsed.data.models) };
  const { providers } = parsed.data;
  const otherProviders = new Map<TutorProviderId, readonly CuratedModelEntry[]>();
  for (const id of TUTOR_PROVIDER_IDS) {
    const entries = providers[id];
    if (id !== DEFAULT_TUTOR_PROVIDER && entries) otherProviders.set(id, curatedEntries(entries));
  }
  return { status: "valid", entries: curatedEntries(providers[DEFAULT_TUTOR_PROVIDER] ?? []), otherProviders };
}

/** The entries of one provider in a decoded `tutor/models.yaml`; throws like `parseTutorModels`. */
export function parseCuratedModelsFile(input: unknown, provider: TutorProviderId = DEFAULT_TUTOR_PROVIDER): readonly CuratedModelEntry[] {
  const { entries, otherProviders } = parseTutorModels(input);
  return provider === DEFAULT_TUTOR_PROVIDER ? entries : otherProviders?.get(provider) ?? [];
}

/** Checks the rules for the entries of one provider and drops what only a reviewer needs. */
function curatedEntries(models: readonly FileEntry[]): readonly CuratedModelEntry[] {
  const seen = new Set<string>();
  for (const entry of models) {
    if (seen.has(entry.model)) throw new Error(`Tutor models file lists ${entry.model} twice`);
    seen.add(entry.model);
    if (entry.tier === "approved" && entry.check === undefined) {
      throw new Error(`Tutor models file approves ${entry.model} without a check`);
    }
    if (!isPattern(entry.model) && NON_CHAT_MODEL.test(entry.model)) {
      throw new Error(`Tutor models file names a non-chat model: ${entry.model}`);
    }
    if (entry.recommend && (isPattern(entry.model) || entry.tier === "excluded")) {
      throw new Error(`Tutor models file cannot recommend ${entry.model}`);
    }
  }
  if (models.filter(({ recommend }) => recommend).length > MAX_TUTOR_RECOMMENDATIONS) {
    throw new Error("Tutor models file recommends too many models for one provider");
  }
  return models.map(({ model, tier, temperature, recommend }) => ({
    model,
    tier,
    ...(temperature === undefined ? {} : { temperature }),
    ...(recommend === undefined ? {} : { recommend }),
  }));
}

/**
 * The models `Automatic` may use from those the provider lists, approved ones first, then the fallback tier,
 * each in the curated order. A pattern adds the matching models in the provider's order. An exact entry wins
 * over every pattern; among patterns, the first one in the file decides. Non-chat models never match (E2).
 */
export function automaticModels(listed: readonly string[], curated: CuratedModels): readonly AutomaticModel[] {
  const chatModels = listed.filter((model) => !NON_CHAT_MODEL.test(model));
  const decidingEntry = new Map<string, CuratedModelEntry>();
  for (const model of chatModels) {
    const entry = entryFor(model, curated.entries);
    if (entry) decidingEntry.set(model, entry);
  }
  const modelsDecidedBy = (entry: CuratedModelEntry) => chatModels.filter((model) => decidingEntry.get(model) === entry);
  return (["approved", "fallback"] as const).flatMap((tier) => curated.entries
    .filter((entry) => entry.tier === tier)
    .flatMap((entry) => modelsDecidedBy(entry).map((model) => ({ model, tier }))));
}

/** The temperature the curated data names for this exact model, if any. */
export function curatedTemperatureFor(model: string, curated: CuratedModels): number | undefined {
  return entryFor(model, curated.entries)?.temperature;
}

/** The tier the curated data gives this exact model, including `excluded`; undefined when no entry names it. */
export function curatedTierOf(model: string, curated: CuratedModels): CuratedTier | undefined {
  return entryFor(model, curated.entries)?.tier;
}

function entryFor(model: string, entries: readonly CuratedModelEntry[]): CuratedModelEntry | undefined {
  return entries.find((entry) => entry.model === model)
    ?? entries.find((entry) => isPattern(entry.model) && patternMatches(entry.model, model));
}

function isPattern(rule: string): boolean {
  return rule.includes("*");
}

function patternMatches(pattern: string, model: string): boolean {
  const parts = pattern.split("*");
  const first = parts[0] ?? "";
  const last = parts.at(-1) ?? "";
  if (!model.startsWith(first) || model.length < first.length + last.length || !model.endsWith(last)) return false;
  let position = first.length;
  for (const part of parts.slice(1, -1)) {
    const found = model.indexOf(part, position);
    if (found < 0 || found + part.length > model.length - last.length) return false;
    position = found + part.length;
  }
  return true;
}
