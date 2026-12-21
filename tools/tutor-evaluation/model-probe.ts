/**
 * Probes the models a provider lists for what the Tutor needs (ADR 0012, P5): a chat answer in the Tutor's
 * JSON contract, at a temperature the model accepts, within the provider timeout. It proposes changes to the
 * curated model list; approval itself stays with a person and the TUT-07 live comparison.
 */
import { curatedTierOf, type CuratedModels } from "../../server/services/tutor/curated-models";
import { TutorProviderError } from "../../server/services/tutor/llm-provider";

export type ProbeOutcome =
  | "ok"
  | "slow"
  | "invalid-response"
  | "rejected"
  | "timeout"
  | "unavailable"
  | "credential-invalid"
  | "rate-limited";

export interface ProbeResult {
  readonly model: string;
  readonly outcome: ProbeOutcome;
  readonly latencyMs: number;
  /** The only temperature the provider accepted for this model, learned during the probe. */
  readonly temperature?: number;
}

export interface ModelListProposal {
  /** Approved models that passed. */
  readonly keep: readonly string[];
  /** Fallback models that passed. */
  readonly keepFallback: readonly string[];
  /** Approved or fallback models the provider lists that failed the probe. */
  readonly failing: readonly ProbeResult[];
  /** Exact approved or fallback entries the provider does not list at all. */
  readonly notOffered: readonly string[];
  /** Passing models the curated list does not name: candidates for `fallback`, never for `approved`. */
  readonly newFallback: readonly { readonly model: string; readonly temperature?: number }[];
  readonly approvedPassing: boolean;
}

/** Outcomes that stop the whole run: every further request would fail the same way. */
export const STOPPING_OUTCOMES: ReadonlySet<ProbeOutcome> = new Set(["credential-invalid", "rate-limited"]);

export function passed(outcome: ProbeOutcome): boolean {
  return outcome === "ok" || outcome === "slow";
}

export function outcomeOfError(error: unknown): ProbeOutcome {
  if (!(error instanceof TutorProviderError)) return "unavailable";
  switch (error.kind) {
    case "credential-invalid":
      return "credential-invalid";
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

interface ProbeRun {
  readonly models: readonly string[];
  /** Asks the model one Tutor question; throws a TutorProviderError on failure. */
  readonly probe: (model: string) => Promise<void>;
  readonly temperatureOf: (model: string) => number | undefined;
  readonly slowMs: number;
  readonly concurrency: number;
  readonly now?: () => number;
}

/** Probes each model once, a few at a time; a stopping outcome ends the run after the requests in flight. */
export async function probeModels(run: ProbeRun): Promise<readonly ProbeResult[]> {
  const now = run.now ?? Date.now;
  const results = new Map<string, ProbeResult>();
  const queue = [...run.models];
  let stopped = false;
  const probeOne = async (model: string): Promise<void> => {
    const startedAt = now();
    let outcome: ProbeOutcome;
    try {
      await run.probe(model);
      outcome = now() - startedAt > run.slowMs ? "slow" : "ok";
    } catch (error) {
      outcome = outcomeOfError(error);
    }
    const temperature = run.temperatureOf(model);
    results.set(model, { model, outcome, latencyMs: now() - startedAt, ...(temperature === undefined ? {} : { temperature }) });
    if (STOPPING_OUTCOMES.has(outcome)) stopped = true;
  };
  const worker = async (): Promise<void> => {
    for (let model = queue.shift(); model !== undefined && !stopped; model = queue.shift()) await probeOne(model);
  };
  await Promise.all(Array.from({ length: Math.max(1, run.concurrency) }, worker));
  return run.models.flatMap((model) => results.get(model) ?? []);
}

/** What the probe suggests for the curated list; it never proposes an approval (ADR 0012). */
export function proposeModelList(results: readonly ProbeResult[], curated: CuratedModels, listed: readonly string[]): ModelListProposal {
  const tierOf = (model: string) => curatedTierOf(model, curated);
  const passing = results.filter(({ outcome }) => passed(outcome));
  const offered = new Set(listed);
  return {
    keep: passing.filter(({ model }) => tierOf(model) === "approved").map(({ model }) => model),
    keepFallback: passing.filter(({ model }) => tierOf(model) === "fallback").map(({ model }) => model),
    failing: results.filter(({ model, outcome }) => !passed(outcome) && isServing(tierOf(model))),
    notOffered: curated.entries
      .filter(({ model, tier }) => isServing(tier) && !model.includes("*") && !offered.has(model))
      .map(({ model }) => model),
    newFallback: passing
      .filter(({ model }) => tierOf(model) === undefined)
      .map(({ model, temperature }) => ({ model, ...(temperature === undefined ? {} : { temperature }) })),
    approvedPassing: passing.some(({ model }) => tierOf(model) === "approved"),
  };
}

function isServing(tier: string | undefined): boolean {
  return tier === "approved" || tier === "fallback";
}

interface ReportMeta {
  readonly date: string;
  readonly origin: CuratedModels["origin"] | "file";
  readonly skipped: readonly string[];
}

/** The probe result as Markdown: one row per model, then the proposal and a YAML snippet to review. */
export function renderProbeReport(results: readonly ProbeResult[], proposal: ModelListProposal, meta: ReportMeta): string {
  const rows = results.map(({ model, outcome, latencyMs, temperature }) =>
    `| ${model} | ${outcome} | ${(latencyMs / 1000).toFixed(1)} s | ${temperature ?? ""} |`);
  const list = (items: readonly string[]) => (items.length > 0 ? items.join(", ") : "none");
  const failing = proposal.failing.map(({ model, outcome }) => `${model} (${outcome})`);
  const lines = [
    `# Tutor model probe ${meta.date}`,
    "",
    `Curated list compared: ${meta.origin}.`,
    "",
    "| Model | Outcome | Time | Temperature needed |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    `- Approved and passing: ${list(proposal.keep)}`,
    `- Fallback and passing: ${list(proposal.keepFallback)}`,
    `- Listed by the curated data but failing: ${list(failing)}`,
    `- Named by the curated data but not offered: ${list(proposal.notOffered)}`,
    `- Not probed (no chat model or over the limit): ${list(meta.skipped)}`,
    proposal.approvedPassing
      ? "- At least one approved model passed."
      : "- **No approved model passed: Automatic uses a substitute or is unavailable.**",
  ];
  if (proposal.newFallback.length > 0) {
    lines.push(
      "",
      "Passing models the list does not name. Add them as `fallback` if wanted; `approved` needs a TUT-07 check:",
      "",
      "```yaml",
      ...proposal.newFallback.flatMap(({ model, temperature }) => [
        `  - model: ${model}`,
        "    tier: fallback",
        ...(temperature === undefined ? [] : [`    temperature: ${temperature}`]),
      ]),
      "```",
    );
  }
  return `${lines.join("\n")}\n`;
}
