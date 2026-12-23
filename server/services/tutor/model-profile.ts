/**
 * The sampling parameters the Tutor sends (LearningQuestions SSOT, model profile). The default is a low
 * temperature; a model that accepts no other value gets the one it supports, so it can be used at all.
 * Each entry is a checked fact about the provider's API, not a tuning knob: the operator verified it
 * against KI:connect, and the evaluation records the value sent (Evaluation SSOT, R-ID-3).
 */
export const TUTOR_TEMPERATURE = 0.2;

/**
 * Exact model IDs whose API rejects the default temperature. Each answers 0.2 with HTTP 400 ("Only the
 * default (1) value is supported") and accepts 1: `openai-gpt5.5` (checked on 2026-11-07),
 * `openai-gpt-5.6-sol` and `openai-gpt-5.6-luna` (checked on 2026-12-20, after the KI:connect update).
 */
const MODEL_TEMPERATURES: ReadonlyMap<string, number> = new Map([
  ["openai-gpt5.5", 1],
  ["openai-gpt-5.6-sol", 1],
  ["openai-gpt-5.6-luna", 1],
]);

/**
 * Temperatures the provider named at run time as the only ones a model supports ("Only the default (1) value
 * is supported"), so a renamed or new model works without a release. The most recent entries only; the model
 * catalog store keeps them across restarts for {@link LEARNED_TEMPERATURE_TTL_MS} (ADR 0012). Each provider has
 * its own, because the same model ID can behave differently elsewhere (ADR 0013).
 */
export type LearnedTemperatures = Map<string, { readonly temperature: number; readonly learnedAt: number }>;

/** The temperatures learned from KI:connect, shared by every client of it in this process. */
export const kiconnectTemperatures: LearnedTemperatures = new Map();
const MAX_LEARNED_TEMPERATURES = 64;
/** How long a learned temperature is kept across restarts without being observed again. */
export const LEARNED_TEMPERATURE_TTL_MS = 30 * 24 * 60 * 60_000;

function keep(learned: LearnedTemperatures, model: string, temperature: number, learnedAt: number): void {
  learned.delete(model);
  learned.set(model, { temperature, learnedAt });
  if (learned.size > MAX_LEARNED_TEMPERATURES) {
    const oldest = learned.keys().next().value;
    if (oldest !== undefined) learned.delete(oldest);
  }
}

/** Keeps the temperature the provider named as the only one this exact model ID supports. */
export function rememberSupportedTemperature(model: string, temperature: number, learned = kiconnectTemperatures): void {
  keep(learned, model, temperature, Date.now());
}

/**
 * The temperature the Tutor sends for this exact (already resolved) model ID: one the provider named at run
 * time, else one the curated model list names (ADR 0012), else the built-in profile, else the default.
 */
export function tutorTemperatureFor(model: string, curatedTemperature?: number, learned = kiconnectTemperatures): number {
  return learned.get(model)?.temperature ?? curatedTemperature ?? MODEL_TEMPERATURES.get(model) ?? TUTOR_TEMPERATURE;
}

/** The learned temperatures in their persisted form. */
export function learnedTemperatureEntries(learned: LearnedTemperatures): readonly { model: string; temperature: number; learnedAt: number }[] {
  return [...learned].map(([model, entry]) => ({ model, ...entry }));
}

/** Takes over persisted temperatures that are still valid; anything malformed or too old is ignored. */
export function restoreLearnedTemperatures(entries: unknown, now = Date.now(), learned = kiconnectTemperatures): void {
  if (!Array.isArray(entries)) return;
  for (const entry of entries.slice(-MAX_LEARNED_TEMPERATURES)) {
    if (typeof entry !== "object" || entry === null) continue;
    const { model, temperature, learnedAt } = entry as Record<string, unknown>;
    if (typeof model !== "string" || model.length === 0 || model.length > 128) continue;
    if (typeof temperature !== "number" || !Number.isFinite(temperature) || temperature < 0 || temperature > 2) continue;
    if (typeof learnedAt !== "number" || learnedAt > now || learnedAt + LEARNED_TEMPERATURE_TTL_MS <= now) continue;
    if (!learned.has(model)) keep(learned, model, temperature, learnedAt);
  }
}
