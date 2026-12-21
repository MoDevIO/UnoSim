import { describe, expect, it } from "vitest";
import {
  COOL_DOWN_STEPS_MS,
  ModelCatalog,
  OUTCOME_WINDOW_MS,
  modelOutcomeOfError,
} from "../../../../server/services/tutor/model-catalog";

function clock(start = 1_000_000) {
  let now = start;
  return { now: () => now, advance: (ms: number) => { now += ms; } };
}

describe("ModelCatalog", () => {
  it("cools a model down for the failing identity after two failures in a row, and only for it", () => {
    const time = clock();
    const catalog = new ModelCatalog(time.now);
    const alice = catalog.identityOf("key-a");
    const bob = catalog.identityOf("key-b");

    catalog.record("model-a", "timeout", alice);
    expect(catalog.automaticCandidates(["model-a", "model-b"], alice)).toEqual(["model-a", "model-b"]);
    catalog.record("model-a", "timeout", alice);

    expect(catalog.healthOf("model-a", alice)).toBe("cooling-down");
    expect(catalog.automaticCandidates(["model-a", "model-b"], alice)).toEqual(["model-b"]);
    // One key alone never switches a model off for other learners.
    expect(catalog.automaticCandidates(["model-a", "model-b"], bob)).toEqual(["model-a", "model-b"]);
  });

  it("cools a model down for everyone once failures come from two identities", () => {
    const catalog = new ModelCatalog(clock().now);
    const alice = catalog.identityOf("key-a");
    const bob = catalog.identityOf("key-b");
    const carol = catalog.identityOf("key-c");

    catalog.record("model-a", "provider-error", alice);
    catalog.record("model-a", "provider-error", bob);

    expect(catalog.healthOf("model-a")).toBe("cooling-down");
    expect(catalog.automaticCandidates(["model-a", "model-b"], carol)).toEqual(["model-b"]);
  });

  it("lets one test request through after the cool-down and cools down longer when it fails", () => {
    const time = clock();
    const catalog = new ModelCatalog(time.now);
    const alice = catalog.identityOf("key-a");
    catalog.record("model-a", "timeout", alice);
    catalog.record("model-a", "timeout", alice);

    time.advance(COOL_DOWN_STEPS_MS[0]);
    expect(catalog.healthOf("model-a", alice)).toBe("probing");
    expect(catalog.automaticCandidates(["model-a", "model-b"], alice)).toEqual(["model-a", "model-b"]);
    catalog.beginAttempt("model-a", alice, 30_000);
    expect(catalog.automaticCandidates(["model-a", "model-b"], alice)).toEqual(["model-b"]);

    catalog.record("model-a", "timeout", alice);
    expect(catalog.healthOf("model-a", alice)).toBe("cooling-down");
    time.advance(COOL_DOWN_STEPS_MS[1] - 1);
    expect(catalog.healthOf("model-a", alice)).toBe("cooling-down");
    time.advance(1);
    catalog.record("model-a", "timeout", alice);
    time.advance(COOL_DOWN_STEPS_MS[2] - 1);
    expect(catalog.healthOf("model-a", alice)).toBe("cooling-down");
  });

  it("makes a model healthy again after a successful request", () => {
    const time = clock();
    const catalog = new ModelCatalog(time.now);
    const alice = catalog.identityOf("key-a");
    catalog.record("model-a", "rejected", alice);
    catalog.record("model-a", "rejected", alice);
    time.advance(COOL_DOWN_STEPS_MS[0]);

    catalog.record("model-a", "success", alice, 1_200);

    expect(catalog.healthOf("model-a", alice)).toBe("healthy");
    catalog.record("model-a", "rejected", alice);
    expect(catalog.healthOf("model-a", alice)).toBe("healthy");
  });

  it("never leaves Automatic without a model because of a cool-down alone", () => {
    const catalog = new ModelCatalog(clock().now);
    const alice = catalog.identityOf("key-a");
    catalog.record("model-a", "timeout", alice);
    catalog.record("model-a", "timeout", alice);

    expect(catalog.automaticCandidates(["model-a"], alice)).toEqual(["model-a"]);
  });

  it("counts only failures that say something about the model", () => {
    expect(modelOutcomeOfError("provider-timeout")).toBe("timeout");
    expect(modelOutcomeOfError("provider-unavailable")).toBe("provider-error");
    expect(modelOutcomeOfError("model-rejected-request")).toBe("rejected");
    expect(modelOutcomeOfError("model-unavailable")).toBe("not-found");
    expect(modelOutcomeOfError("invalid-response")).toBe("invalid-response");
    for (const kind of ["credential-invalid", "rate-limited", "auto-model-unavailable"]) {
      expect(modelOutcomeOfError(kind)).toBeUndefined();
    }
  });

  it("tells identities apart only within one process", () => {
    const first = new ModelCatalog();
    const second = new ModelCatalog();
    expect(first.identityOf("key-a")).toBe(first.identityOf("key-a"));
    expect(first.identityOf("key-a")).not.toBe(first.identityOf("key-b"));
    expect(first.identityOf("key-a")).not.toBe(second.identityOf("key-a"));
  });

  it("writes a snapshot without identities and restores a running cool-down from it", () => {
    const time = clock();
    const catalog = new ModelCatalog(time.now);
    const alice = catalog.identityOf("key-a");
    const bob = catalog.identityOf("key-b");
    catalog.record("model-a", "timeout", alice);
    catalog.record("model-a", "timeout", bob);
    catalog.record("model-b", "success", alice, 800);

    const snapshot = JSON.parse(JSON.stringify(catalog.toSnapshot())) as unknown;
    const text = JSON.stringify(snapshot);
    expect(text).not.toContain(alice);
    expect(text).not.toContain(bob);
    expect(text).not.toContain("key-a");

    const restored = new ModelCatalog(time.now);
    restored.restore(snapshot);
    expect(restored.healthOf("model-a")).toBe("cooling-down");
    expect(restored.toSnapshot().models["model-b"]).toMatchObject({ counts: { success: 1 }, latenciesMs: [800] });
  });

  it("drops expired entries and ignores a malformed snapshot", () => {
    const time = clock();
    const catalog = new ModelCatalog(time.now);
    const alice = catalog.identityOf("key-a");
    catalog.record("model-a", "success", alice);
    const snapshot = catalog.toSnapshot();

    time.advance(OUTCOME_WINDOW_MS);
    const later = new ModelCatalog(time.now);
    later.restore(snapshot);
    expect(later.toSnapshot().models).toEqual({});

    for (const malformed of [null, "text", { version: 2, models: {} }, { version: 1, models: { "model-a": { windowStartedAt: "x" } } }]) {
      const empty = new ModelCatalog(time.now);
      empty.restore(malformed);
      expect(empty.toSnapshot().models).toEqual({});
    }
  });
});
