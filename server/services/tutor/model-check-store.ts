import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { z } from "@shared/zod";
import { tutorModelSchema, type TutorModelStatus } from "@shared/tutor";
import { MODEL_CHECK_VERSION, type ModelCheckVerdict } from "./model-check";

/** A result counts for this long; the provider may change a model behind the same ID. */
export const MODEL_CHECK_TTL_MS = 30 * 24 * 60 * 60_000;
const MAX_RESULTS = 512;
const MAX_FILE_BYTES = 1024 * 1024;

const storedResultSchema = z.strictObject({
  provider: z.string().check(z.minLength(1), z.maxLength(64)),
  model: tutorModelSchema,
  checkVersion: z.number().check(z.int(), z.gte(1)),
  checkedAt: z.number().check(z.int(), z.gte(0)),
  passed: z.boolean(),
  reason: z.optional(z.enum(["technical", "subject"])),
});
const storedFileSchema = z.strictObject({ version: z.literal(1), results: z.array(z.unknown()) });

export type StoredModelCheck = z.infer<typeof storedResultSchema>;

interface StoreLogger {
  warn(message: string): void;
}

/**
 * The results of the model checks, shared by everyone on this instance (ADR 0013, point 8). The file names
 * provider, model, check version, date and result: no key, no hash of a key, no person and no model answer.
 * Without a file the results live in memory only.
 */
export class ModelCheckStore {
  private readonly results = new Map<string, StoredModelCheck>();
  private writing: Promise<void> = Promise.resolve();

  constructor(
    private readonly file?: string,
    private readonly logger?: StoreLogger,
    private readonly now: () => number = Date.now,
  ) {}

  private static keyOf(provider: string, model: string): string {
    return `${provider}\n${model}`;
  }

  /** The result that still counts for this model, if any. */
  resultOf(provider: string, model: string): StoredModelCheck | undefined {
    const result = this.results.get(ModelCheckStore.keyOf(provider, model));
    return result && this.counts(result) ? result : undefined;
  }

  /** Whether this model passed a check that still counts, so `Automatic` may use it as a substitute. */
  hasPassed(provider: string, model: string): boolean {
    return this.resultOf(provider, model)?.passed === true;
  }

  /** The model status with the check results learners may see; an unchecked model stays as it is. */
  withResults(provider: string, models: readonly TutorModelStatus[]): readonly TutorModelStatus[] {
    return models.map((status) => {
      const result = this.resultOf(provider, status.model);
      if (!result) return status;
      const { passed, reason, checkedAt } = result;
      return { ...status, check: { passed, checkedAt, ...(reason ? { reason } : {}) } };
    });
  }

  /** Replaces the result of an earlier check and returns the stored one once it is written. */
  async record(provider: string, model: string, verdict: ModelCheckVerdict): Promise<StoredModelCheck> {
    const result: StoredModelCheck = { provider, model, checkVersion: MODEL_CHECK_VERSION, checkedAt: this.now(), ...verdict };
    this.keep(result);
    this.writing = this.writing.then(() => this.write()).catch(() => this.logger?.warn("Tutor model checks could not be written"));
    await this.writing;
    return result;
  }

  async load(): Promise<void> {
    if (this.file === undefined) return;
    let text: string;
    try {
      text = await readFile(this.file, "utf8");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") this.logger?.warn("Tutor model checks could not be read; starting empty");
      return;
    }
    const parsed = text.length > MAX_FILE_BYTES ? undefined : storedFileSchema.safeParse(parseJson(text));
    if (!parsed?.success) {
      this.logger?.warn("Tutor model checks are invalid; starting empty");
      return;
    }
    for (const entry of parsed.data.results) {
      const result = storedResultSchema.safeParse(entry);
      if (result.success && this.counts(result.data)) this.keep(result.data);
    }
  }

  private counts({ checkVersion, checkedAt }: StoredModelCheck): boolean {
    const age = this.now() - checkedAt;
    return checkVersion === MODEL_CHECK_VERSION && age >= 0 && age < MODEL_CHECK_TTL_MS;
  }

  private keep(result: StoredModelCheck): void {
    const key = ModelCheckStore.keyOf(result.provider, result.model);
    this.results.delete(key);
    this.results.set(key, result);
    if (this.results.size <= MAX_RESULTS) return;
    const oldest = this.results.keys().next().value;
    if (oldest !== undefined) this.results.delete(oldest);
  }

  private async write(): Promise<void> {
    if (this.file === undefined) return;
    const results = [...this.results.values()].filter((result) => this.counts(result));
    await mkdir(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify({ version: 1, results }), "utf8");
    await rename(temporary, this.file);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}
