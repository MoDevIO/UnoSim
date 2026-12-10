import { createHash } from "node:crypto";
import type { ResolvedLibrary } from "@shared/libraries";
import type { CompilationResult } from "@shared/compilation-result";
import { libraryIdentity } from "./workers/compile-worker-utils";

/**
 * The cache key of a compile request: everything that changes the build output. The library order
 * does not, so the identities are sorted; a missing board or entry file counts as the default.
 */
export function compileCacheKey(
  code: string,
  headers?: Array<{ name: string; content: string }>,
  options?: { fqbn?: string; libraries?: readonly ResolvedLibrary[]; entryFile?: string },
): string {
  const combinedInput = JSON.stringify({
    cacheVersion: 1,
    code,
    headers: headers || [],
    fqbn: options?.fqbn || "",
    libraries: (options?.libraries ?? []).map(libraryIdentity).sort((a, b) => a.localeCompare(b)),
    entryFile: options?.entryFile || "sketch.ino",
  });
  return createHash("sha256").update(combinedInput).digest("hex");
}

/** Compile results by cache key, at most `maxEntries`: a read refreshes an entry, a write evicts the least recently used. */
export class CompilationCache extends Map<string, { result: CompilationResult; timestamp: number }> {
  constructor(private readonly maxEntries = 100) {
    super();
  }

  override get(key: string) {
    const entry = super.get(key);
    if (entry) {
      super.delete(key);
      super.set(key, entry);
    }
    return entry;
  }

  override set(key: string, value: { result: CompilationResult; timestamp: number }) {
    super.delete(key);
    super.set(key, value);
    while (this.size > this.maxEntries) {
      const oldest = this.keys().next().value;
      if (oldest === undefined) break;
      super.delete(oldest);
    }
    return this;
  }
}
