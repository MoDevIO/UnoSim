import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import type { ModelCatalog } from "./model-catalog";
import { learnedTemperatureEntries, restoreLearnedTemperatures } from "./model-profile";

/** How often the learned facts are written while the server runs. */
export const MODEL_CATALOG_SAVE_INTERVAL_MS = 5 * 60_000;
const MAX_SNAPSHOT_BYTES = 1024 * 1024;

interface StoreLogger {
  warn(message: string): void;
}

/**
 * Keeps the learned model facts across restarts (ADR 0012): the catalog's counts and cool-downs and the
 * temperatures learned from refusals. The file holds model IDs, counts, times and temperatures only; no
 * credential, credential hash, prompt or learner data. A missing or unreadable file means an empty start.
 */
export class ModelCatalogStore {
  private timer: ReturnType<typeof setInterval> | undefined;

  constructor(
    private readonly catalog: ModelCatalog,
    private readonly file: string,
    private readonly logger?: StoreLogger,
  ) {}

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
    if (typeof parsed !== "object" || parsed === null) return;
    const { catalog, temperatures } = parsed as { catalog?: unknown; temperatures?: unknown };
    this.catalog.restore(catalog);
    restoreLearnedTemperatures(temperatures);
  }

  async save(): Promise<void> {
    const snapshot = { catalog: this.catalog.toSnapshot(), temperatures: learnedTemperatureEntries() };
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
