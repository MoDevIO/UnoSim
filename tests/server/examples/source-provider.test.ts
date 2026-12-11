import { describe, expect, it, vi } from "vitest";
import { ExamplesCache, toSourceCacheKey } from "../../../server/services/examples/examples-cache";
import { ExamplesLoadController } from "../../../server/services/examples/examples-load-controller";
import { SourceProvider, type RequestContext } from "../../../server/services/examples/source-provider";
import type { LoadedCourseContentSnapshot } from "../../../server/services/course-content/course-content-loader";

const revisionA = "a".repeat(40);
const revisionB = "b".repeat(40);
const context = { identity: "browser-a", requestId: "request-a" };

function snapshot(marker: string): LoadedCourseContentSnapshot {
  // Partial snapshot: these tests do not exercise tutor data, so the missing fields are cast away.
  return {
    contentBytes: marker.length,
    examples: [{
      id: marker, title: marker, category: "Test", main: "main.ino", source: "external" as const,
      files: [{ name: "main.ino", path: "main.ino", content: marker }],
    }],
  } satisfies Partial<LoadedCourseContentSnapshot> as LoadedCourseContentSnapshot;
}

function harness(
  resolve: (repository: string, ref: string, context: RequestContext) => Promise<string>,
  load: (_repository: string, revision: string) => Promise<LoadedCourseContentSnapshot>,
) {
  let now = 0;
  const cache = new ExamplesCache({ maxSources: 8, maxSnapshots: 8, maxSnapshotBytes: 10_000, now: () => now });
  const loads = new ExamplesLoadController({
    maxConcurrentLoads: 4, maxLoadQueue: 4, maxOutboundFetches: 8, globalLoadStartsPerMinute: 20,
    now: () => now,
  });
  const provider = new SourceProvider({ resolve }, { load }, cache, loads, {
    refreshMs: 100, refreshRetryMs: 30, now: () => now,
  });
  return { provider, cache, setNow: (value: number) => { now = value; } };
}

describe("repository/ref source provider", () => {
  it("re-resolves after TTL but reuses the immutable snapshot when SHA is unchanged", async () => {
    const resolver = vi.fn(async () => revisionA);
    const loader = vi.fn(async () => snapshot("a"));
    const { provider, setNow } = harness(resolver, loader);
    await provider.resolve("owner/repo", "main", context, false);
    setNow(101);
    await provider.resolve("owner/repo", "main", context, false);
    expect(resolver).toHaveBeenCalledTimes(2);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("does not fetch an arbitrary client-provided revision", async () => {
    const resolver = vi.fn(async () => revisionA);
    const loader = vi.fn(async () => snapshot("a"));
    const { provider } = harness(resolver, loader);

    await expect(provider.getRevision("owner/repo", revisionA, context))
      .rejects.toMatchObject({ code: "INVALID_REVISION" });
    await provider.resolve("owner/repo", "main", context, false);
    await expect(provider.getRevision("owner/repo", revisionA, context))
      .resolves.toMatchObject({ repository: "owner/repo", revision: revisionA });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("fully loads a new SHA before atomically activating it and keeps LKG on failure", async () => {
    const resolver = vi.fn().mockResolvedValueOnce(revisionA).mockResolvedValue(revisionB);
    const loader = vi.fn(async (_repository: string, revision: string) => {
      if (revision === revisionB) throw new Error("invalid snapshot");
      return snapshot("a");
    });
    const { provider, setNow } = harness(resolver, loader);
    const first = await provider.resolve("owner/repo", "main", context, false);
    setNow(101);
    const fallback = await provider.resolve("owner/repo", "main", context, false);
    expect(first.revision).toBe(revisionA);
    expect(fallback).toMatchObject({ revision: revisionA, stale: true, status: "cache" });
    setNow(120);
    await provider.resolve("owner/repo", "main", context, false);
    expect(resolver).toHaveBeenCalledTimes(2);
  });

  it("activates a successfully validated new SHA after TTL", async () => {
    const resolver = vi.fn().mockResolvedValueOnce(revisionA).mockResolvedValueOnce(revisionB);
    const loader = vi.fn(async (_repository: string, revision: string) => snapshot(revision));
    const { provider, setNow } = harness(resolver, loader);
    await expect(provider.resolve("owner/repo", "main", context, false)).resolves.toMatchObject({ revision: revisionA });
    setNow(101);
    await expect(provider.resolve("owner/repo", "main", context, false)).resolves.toMatchObject({
      revision: revisionB, stale: false,
    });
    expect(loader).toHaveBeenCalledTimes(2);
  });

  it("does not mark a source stale when a request aborts during refresh", async () => {
    const controller = new AbortController();
    const resolver = vi.fn()
      .mockResolvedValueOnce(revisionA)
      .mockImplementationOnce(async (_repository: string, _ref: string, request: RequestContext) => {
        controller.abort();
        throw request.signal?.reason;
      })
      .mockResolvedValue(revisionA);
    const loader = vi.fn(async () => snapshot("a"));
    const { provider, setNow } = harness(resolver, loader);
    await provider.resolve("owner/repo", "main", context, false);
    setNow(101);

    await expect(provider.resolve("owner/repo", "main", { ...context, signal: controller.signal }, false))
      .rejects.toMatchObject({ name: "AbortError" });
    await expect(provider.resolve("owner/repo", "main", context, false)).resolves.toMatchObject({ stale: false });
    expect(resolver).toHaveBeenCalledTimes(3);
  });

  it("keeps a shared refresh alive while another request still needs it", async () => {
    let release!: () => void;
    let loadSignal!: AbortSignal;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const resolver = vi.fn(async (_repository: string, _ref: string, request: RequestContext) => {
      loadSignal = request.signal!;
      await gate;
      return revisionA;
    });
    const loader = vi.fn(async () => snapshot("a"));
    const { provider } = harness(resolver, loader);
    const firstController = new AbortController();
    const secondController = new AbortController();
    const first = provider.resolve("owner/repo", "main", { ...context, signal: firstController.signal }, false);
    const second = provider.resolve("owner/repo", "main", { ...context, requestId: "request-b", signal: secondController.signal }, false);
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledTimes(1));

    firstController.abort(new DOMException("First client left", "AbortError"));
    expect(loadSignal.aborted).toBe(false);
    release();

    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(second).resolves.toMatchObject({ revision: revisionA, stale: false });
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("aborts a shared refresh after its final request leaves", async () => {
    let loadSignal!: AbortSignal;
    const resolver = vi.fn(async (_repository: string, _ref: string, request: RequestContext) => {
      loadSignal = request.signal!;
      return new Promise<string>((_resolve, reject) => {
        loadSignal.addEventListener("abort", () => reject(loadSignal.reason), { once: true });
      });
    });
    const { provider } = harness(resolver, vi.fn(async () => snapshot("a")));
    const firstController = new AbortController();
    const secondController = new AbortController();
    const first = provider.resolve("owner/repo", "main", { ...context, signal: firstController.signal }, false);
    const second = provider.resolve("owner/repo", "main", { ...context, requestId: "request-b", signal: secondController.signal }, false);
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledTimes(1));

    firstController.abort(new DOMException("First client left", "AbortError"));
    secondController.abort(new DOMException("Second client left", "AbortError"));

    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    expect(loadSignal.aborted).toBe(true);
  });

  it("does not activate a source after every request cancels", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const resolver = vi.fn()
      .mockResolvedValueOnce(revisionA)
      .mockImplementationOnce(async () => {
        await gate;
        return revisionA;
      });
    const { provider, cache, setNow } = harness(resolver, vi.fn(async () => snapshot("a")));
    await provider.resolve("owner/repo", "main", context, false);
    setNow(101);
    const controller = new AbortController();
    const pending = provider.resolve("owner/repo", "main", { ...context, signal: controller.signal }, false);
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledTimes(1));

    controller.abort(new DOMException("Client left", "AbortError"));
    await expect(pending).rejects.toMatchObject({ name: "AbortError" });
    release();
    await vi.waitFor(() => expect(cache.getStats().sourceFlights).toBe(0));

    expect(cache.getSource(toSourceCacheKey("owner/repo", "main"))?.checkedAt).toBe(0);
  });

  it("shares singleflight only for identical repository/ref sources", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    const resolver = vi.fn(async () => { await gate; return revisionA; });
    const loader = vi.fn(async () => snapshot("a"));
    const { provider } = harness(resolver, loader);
    const first = provider.resolve("owner/repo", "main", context, false);
    const same = provider.resolve("owner/repo", "main", { ...context, identity: "browser-b" }, false);
    const different = provider.resolve("owner/repo", "preview", context, false);
    await vi.waitFor(() => expect(resolver).toHaveBeenCalledTimes(2));
    release();
    await Promise.all([first, same, different]);
    expect(loader).toHaveBeenCalledTimes(1);
  });

  it("never shares LKG across different repository/ref sources", async () => {
    const resolver = vi.fn(async (repository: string, ref: string) => {
      if (repository === "other/repo" || ref === "preview") throw new Error("missing");
      return revisionA;
    });
    const { provider } = harness(resolver, vi.fn(async () => snapshot("a")));
    await provider.resolve("owner/repo", "main", context, false);
    await expect(provider.resolve("other/repo", "main", context, false)).rejects.toMatchObject({ code: "SOURCE_UNAVAILABLE" });
    await expect(provider.resolve("owner/repo", "preview", context, false)).rejects.toMatchObject({ code: "SOURCE_UNAVAILABLE" });
  });
});
