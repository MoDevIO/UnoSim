import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModelCatalog } from "./model-catalog";
import { kiconnectTemperatures, learnedTemperatureEntries, restoreLearnedTemperatures, type LearnedTemperatures } from "./model-profile";

/** How often the learned facts are written while the server runs. */
export const MODEL_CATALOG_SAVE_INTERVAL_MS = 5 * 60_000;
const MAX_SNAPSHOT_BYTES = 1024 * 1024;

interface StoreLogger {
  warn(message: string): void;
}

/** The learned facts about the models of one provider. */
interface LearnedModelFacts {
  readonly catalog: ModelCatalog;
  readonly temperatures: LearnedTemperatures;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function snapshotOf({ catalog, temperatures }: LearnedModelFacts) {
  return { catalog: catalog.toSnapshot(), temperatures: learnedTemperatureEntries(temperatures) };
}

function restoreFacts(facts: LearnedModelFacts, snapshot: unknown): void {
  if (!isRecord(snapshot)) return;
  facts.catalog.restore(snapshot.catalog);
  restoreLearnedTemperatures(snapshot.temperatures, Date.now(), facts.temperatures);
}

/**
 * Keeps the learned model facts across restarts (ADR 0012): the catalog's counts and cool-downs and the
 * temperatures learned from refusals. The file holds model IDs, counts, times and temperatures only; no
 * credential, credential hash, prompt or learner data. A missing or unreadable file means an empty start.
 * The facts about KI:connect stay at the top level, where files from before ADR 0013 have them; the other
 * providers follow under `providers`, which an older server ignores.
 */
export class ModelCatalogStore {
  private timer: ReturnType<typeof setInterval> | undefined;

  private readonly kiconnect: LearnedModelFacts;

  constructor(
    catalog: ModelCatalog,
    private readonly file: string,
    private readonly logger?: StoreLogger,
    private readonly others: ReadonlyMap<string, LearnedModelFacts> = new Map(),
  ) {
    this.kiconnect = { catalog, temperatures: kiconnectTemperatures };
  }

  async load(): Promise<void> {
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.logger?.warn("Tutor model catalog could not be read; starting empty");
      return;
    }
    if (text.length > MAX_SNAPSHOT_BYTES) {
      this.logger?.warn("Tutor model catalog is too large; starting empty");
      return;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      this.logger?.warn("Tutor model catalog is invalid; starting empty");
      return;
    }
    if (!isRecord(parsed)) return;
    restoreFacts(this.kiconnect, parsed);
    const providers = isRecord(parsed.providers) ? parsed.providers : {};
    for (const [id, facts] of this.others) restoreFacts(facts, providers[id]);
  }

  async save(): Promise<void> {
    const providers = Object.fromEntries([...this.others].map(([id, facts]) => [id, snapshotOf(facts)]));
    const snapshot = { ...snapshotOf(this.kiconnect), ...(this.others.size > 0 ? { providers } : {}) };
    await mkdir(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(snapshot), "utf8");
    await rename(temporary, this.file);
  }

  /** Writes the facts every few minutes; the timer does not keep the process alive. */
  start(intervalMs = MODEL_CATALOG_SAVE_INTERVAL_MS): void {
    this.stopTimer();
    this.timer = setInterval(() => {
      this.save().catch(() => this.logger?.warn("Tutor model catalog could not be written"));
    }, intervalMs);
    this.timer.unref();
  }

  /** Stops the timer and writes the facts once more. */
  async stop(): Promise<void> {
    this.stopTimer();
    await this.save().catch(() => this.logger?.warn("Tutor model catalog could not be written"));
  }

  private stopTimer(): void {
    if (this.timer !== undefined) clearInterval(this.timer);
    this.timer = undefined;
  }
}
