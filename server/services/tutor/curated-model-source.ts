import type { TutorProviderId } from "@shared/tutor-providers";
import { config } from "../../config";
import {
  automaticModels,
  curatedTemperatureFor,
  type AutomaticModel,
  type CuratedModelEntry,
  type CuratedModelView,
  type CuratedModels,
  type TutorModelsCapability,
} from "./curated-models";
import { automaticTutorModels } from "./model-preference";

interface CuratedModelSourceOptions {
  /** Reads `tutor/models.yaml` of the server's configured default examples source, never of a browser override. */
  readonly load?: () => Promise<TutorModelsCapability>;
  readonly refreshMs?: number;
  readonly logger?: { warn(message: string): void };
  readonly now?: () => number;
}

/**
 * The curated base data in force (ADR 0012, point 2): the operator pin `UNOSIM_TUTOR_AUTO_MODELS` if set, else the
 * last valid `tutor/models.yaml` of the default examples source, else the built-in defaults. Reading it never
 * waits for the network: a refresh runs in the background, and a missing or invalid file keeps the last valid one.
 */
export class CuratedModelSource implements CuratedModelView {
  private fromExamples: readonly CuratedModelEntry[] | undefined;
  private forOtherProviders: ReadonlyMap<TutorProviderId, readonly CuratedModelEntry[]> = new Map();
  private checkedAt = Number.NEGATIVE_INFINITY;
  private refreshing: Promise<void> | undefined;
  private lastProblem: string | undefined;
  private warnedNoApproval = false;

  constructor(private readonly options: CuratedModelSourceOptions = {}) {}

  current(): CuratedModels {
    if (config.tutor.autoModelsPinned) return { origin: "environment", entries: exact(config.tutor.autoModels) };
    this.refreshWhenDue();
    return this.fromExamples
      ? { origin: "examples", entries: this.fromExamples }
      : { origin: "built-in", entries: exact(config.tutor.autoModels) };
  }

  /** The models `Automatic` may use from the provider list, in order and with their tier. */
  automaticModels(listed: readonly string[]): readonly AutomaticModel[] {
    const curated = this.current();
    // The pin and the built-in defaults name exact, approved IDs only (E2).
    if (curated.origin !== "examples") {
      return automaticTutorModels(listed, curated.entries.map(({ model }) => model)).map((model) => ({ model, tier: "approved" }));
    }
    return automaticModels(listed, curated);
  }

  temperatureFor(model: string): number | undefined {
    return curatedTemperatureFor(model, this.current());
  }

  /**
   * The entries of `tutor/models.yaml` for a provider besides KI:connect (ADR 0014). The operator pin and the
   * built-in defaults name KI:connect models and never apply here.
   */
  viewFor(provider: TutorProviderId): CuratedModelView {
    const current = (): CuratedModels => {
      this.refreshWhenDue();
      return { origin: "examples", entries: this.forOtherProviders.get(provider) ?? [] };
    };
    return {
      current,
      automaticModels: (listed) => automaticModels(listed, current()),
      temperatureFor: (model) => curatedTemperatureFor(model, current()),
    };
  }

  /** Loads the file now; at most one load runs at a time. */
  refresh(): Promise<void> {
    if (!this.options.load) return Promise.resolve();
    this.refreshing ??= this.load(this.options.load).finally(() => {
      this.refreshing = undefined;
    });
    return this.refreshing;
  }

  /** Starts the first load in the background, so the first Tutor request finds the list in force. */
  start(): void {
    this.refreshWhenDue();
  }

  private refreshWhenDue(): void {
    const now = (this.options.now ?? Date.now)();
    if (now - this.checkedAt < (this.options.refreshMs ?? config.examples.refreshMs)) return;
    this.checkedAt = now;
    this.refresh().catch(() => undefined);
  }

  private async load(load: () => Promise<TutorModelsCapability>): Promise<void> {
    let capability: TutorModelsCapability;
    try {
      capability = await load();
    } catch {
      return; // The examples source is unreachable: keep what is in force; the examples service logs the cause.
    }
    if (capability.status === "valid") {
      this.fromExamples = capability.entries;
      this.forOtherProviders = capability.otherProviders ?? new Map();
      this.lastProblem = undefined;
      this.reportApproval(capability.entries);
      return;
    }
    if (capability.status === "invalid" && capability.reason !== this.lastProblem) {
      this.lastProblem = capability.reason;
      this.options.logger?.warn(`[Tutor] tutor/models.yaml is invalid, keeping the last valid model list: ${capability.reason}`);
    }
  }

  /** A list without any approved model leaves Automatic with substitutes only; the operator hears it once (P5). */
  private reportApproval(entries: readonly CuratedModelEntry[]): void {
    const approves = entries.some(({ tier }) => tier === "approved");
    if (!approves && !this.warnedNoApproval) {
      this.options.logger?.warn("[Tutor] tutor/models.yaml approves no model; Automatic uses fallback models only");
    }
    this.warnedNoApproval = !approves;
  }
}

function exact(models: readonly string[]): readonly CuratedModelEntry[] {
  return models.map((model) => ({ model, tier: "approved" }));
}
