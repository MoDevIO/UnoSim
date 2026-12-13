import { readdir, rm, stat } from "node:fs/promises";
import { join } from "node:path";
import { getFastTmpBaseDir } from "../../shared/utils/temp-paths.ts";

/** Abandoned temp artifacts are removed once they are older than this. */
export const TEMP_ARTIFACT_MAX_AGE_MS = 5 * 60 * 1000;

/** Default age of an orphan: the longest sandbox lifetime the configuration allows (24 h), plus the margin. */
const DEFAULT_ORPHAN_MAX_AGE_MS = 86_400_000 + TEMP_ARTIFACT_MAX_AGE_MS;

/** Sketch directories of simulation runs; finished ones are renamed to `<id>.cleanup`. */
export function sandboxTempDir(): string {
  return join(getFastTmpBaseDir(), "unosim-temp");
}

/** Per-worker directories of the compile workers. */
export function workerBuildRoot(): string {
  return join(getFastTmpBaseDir(), "unosim-worker-build");
}

interface SweepOptions {
  /** The process-relative temp directory swept since before the shared temp directory existed. */
  legacyTempDir: string;
  now?: number;
  maxAgeMs?: number;
  /**
   * Age after which an entry without the cleanup suffix is abandoned: the run directory of a backend that
   * ended without renaming it, or a test-run directory. No run outlives the sandbox lifetime, so callers
   * pass at least that.
   */
  orphanMaxAgeMs?: number;
}

/**
 * Removes temp artifacts that no run or compile uses any more, in the
 * directories that sandbox runs and compile workers actually write to:
 * `.cleanup` directories and `.cleanup.json` files of finished runs and
 * per-sketch build directories that a compile left in `build-output` once
 * they are older than `maxAgeMs`, and any other entry once it is older than
 * `orphanMaxAgeMs`. Returns the number of removed entries; never throws.
 */
export async function sweepTempArtifacts(options: SweepOptions): Promise<number> {
  const now = options.now ?? Date.now();
  const cutoff = now - (options.maxAgeMs ?? TEMP_ARTIFACT_MAX_AGE_MS);
  const orphanCutoff = now - (options.orphanMaxAgeMs ?? DEFAULT_ORPHAN_MAX_AGE_MS);
  const isCleanupItem = (name: string) => name.endsWith(".cleanup") || name.endsWith(".cleanup.json");
  const isStale = (name: string, mtimeMs: number) => mtimeMs < (isCleanupItem(name) ? cutoff : orphanCutoff);
  let removed = await removeStaleEntries(options.legacyTempDir, isStale);
  removed += await removeStaleEntries(sandboxTempDir(), isStale);
  for (const worker of await listEntries(workerBuildRoot())) {
    if (!worker.startsWith("worker_")) continue;
    removed += await removeStaleEntries(join(workerBuildRoot(), worker, "build-output"), (_name, mtimeMs) => mtimeMs < cutoff);
  }
  return removed;
}

async function listEntries(dir: string): Promise<string[]> {
  try {
    return await readdir(dir);
  } catch {
    return [];
  }
}

async function removeStaleEntries(dir: string, isStale: (name: string, mtimeMs: number) => boolean): Promise<number> {
  let removed = 0;
  for (const name of await listEntries(dir)) {
    const path = join(dir, name);
    try {
      if (!isStale(name, (await stat(path)).mtimeMs)) continue;
      await rm(path, { recursive: true, force: true });
      removed++;
    } catch {
      // Removed concurrently or not accessible; the next sweep retries.
    }
  }
  return removed;
}
