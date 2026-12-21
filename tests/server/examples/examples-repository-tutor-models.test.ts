import { describe, expect, it, vi } from "vitest";
import type { ParsedExamplesConfig } from "../../../server/config";
import { ExamplesRepository } from "../../../server/services/examples/examples-repository";

const revision = "b".repeat(40);
const repositoryConfig: ParsedExamplesConfig = {
  mode: "repository-ref", source: "default/repo", ref: "main", repository: "default/repo",
  refreshMs: 300_000, refreshRetryMs: 30_000, timeoutMs: 5_000, maxManifestBytes: 262_144,
  maxFileBytes: 131_072, maxTotalBytes: 1_048_576, maxFiles: 100,
  allowedHosts: ["api.github.com", "raw.githubusercontent.com"],
  validateRateLimitMaxRequests: 5, overrideRateLimitMaxRequests: 60, globalLoadStartsPerMinute: 20,
  maxConcurrentLoads: 4, maxLoadQueue: 32, maxFileFetchConcurrency: 8, maxOutboundFetches: 16,
  maxSources: 32, snapshotCacheMaxEntries: 64, snapshotCacheMaxBytes: 67_108_864,
};
const tutorModels = { status: "valid" as const, entries: [{ model: "approved-model", tier: "approved" as const }] };
const snapshot = {
  repository: "default/repo", revision, contentBytes: 1, lastAccessedAt: 1,
  exampleTutorAnnotations: new Map(), examples: [], tutorModels,
};

describe("examples repository Tutor model list (ADR 0012)", () => {
  it("reads tutor/models.yaml from the configured default source only, at default priority", async () => {
    const resolve = vi.fn(async () => ({ revision, snapshot, status: "cache" as const, stale: false }));
    const repository = new ExamplesRepository({
      examplesConfig: repositoryConfig,
      builtInProvider: { getExamples: async () => [] },
      sourceProvider: { resolve, getRevision: vi.fn() },
    });

    await expect(repository.defaultTutorModels()).resolves.toEqual(tutorModels);
    expect(resolve).toHaveBeenCalledOnce();
    expect(resolve).toHaveBeenCalledWith("default/repo", "main", expect.objectContaining({ sourcePriority: "default" }), false);
  });

  it("reports the list as absent when the snapshot carries none", async () => {
    const { tutorModels: _omitted, ...withoutModels } = snapshot;
    const repository = new ExamplesRepository({
      examplesConfig: repositoryConfig,
      builtInProvider: { getExamples: async () => [] },
      sourceProvider: { resolve: vi.fn(async () => ({ revision, snapshot: withoutModels, status: "cache" as const, stale: false })), getRevision: vi.fn() },
    });

    await expect(repository.defaultTutorModels()).resolves.toEqual({ status: "absent" });
  });

  it("reports the list as absent in built-in mode without asking any source", async () => {
    const resolve = vi.fn();
    const repository = new ExamplesRepository({
      examplesConfig: { ...repositoryConfig, mode: "builtin", source: "", ref: "", repository: null },
      builtInProvider: { getExamples: async () => [] },
      sourceProvider: { resolve, getRevision: vi.fn() },
    });

    await expect(repository.defaultTutorModels()).resolves.toEqual({ status: "absent" });
    expect(resolve).not.toHaveBeenCalled();
  });
});
