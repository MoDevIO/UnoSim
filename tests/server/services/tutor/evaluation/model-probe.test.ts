import { describe, expect, it } from "vitest";
import type { CuratedModels } from "../../../../../server/services/tutor/curated-models";
import { TutorProviderError } from "../../../../../server/services/tutor/llm-provider";
import {
  outcomeOfError,
  probeModels,
  proposeModelList,
  renderProbeReport,
  type ProbeResult,
} from "../../../../../tools/tutor-evaluation/model-probe";

const curated: CuratedModels = {
  origin: "examples",
  entries: [
    { model: "approved-model", tier: "approved" },
    { model: "gone-model", tier: "approved" },
    { model: "excluded-model", tier: "excluded" },
    { model: "vendor-*", tier: "fallback" },
  ],
};

/** A clock that each probe moves forward by the model's simulated answer time. */
function clock() {
  let time = 0;
  return { now: () => time, advance: (ms: number) => { time += ms; } };
}

describe("Tutor model probe (ADR 0012, P5)", () => {
  it("maps provider errors to probe outcomes", () => {
    expect(outcomeOfError(new TutorProviderError("provider-timeout"))).toBe("timeout");
    expect(outcomeOfError(new TutorProviderError("model-rejected-request"))).toBe("rejected");
    expect(outcomeOfError(new TutorProviderError("invalid-response"))).toBe("invalid-response");
    expect(outcomeOfError(new TutorProviderError("credential-invalid"))).toBe("credential-invalid");
    expect(outcomeOfError(new TutorProviderError("rate-limited"))).toBe("rate-limited");
    expect(outcomeOfError(new TutorProviderError("model-unavailable"))).toBe("unavailable");
    expect(outcomeOfError(new Error("network"))).toBe("unavailable");
  });

  it("probes each model, marks slow answers and keeps the list order", async () => {
    const time = clock();
    const answers: Record<string, number> = { "fast-model": 2_000, "slow-model": 20_000 };
    const results = await probeModels({
      models: ["slow-model", "fast-model", "broken-model"],
      probe: async (model) => {
        time.advance(answers[model] ?? 0);
        if (!(model in answers)) throw new TutorProviderError("invalid-response");
      },
      temperatureOf: (model) => (model === "fast-model" ? 1 : undefined),
      slowMs: 15_000,
      concurrency: 1,
      now: time.now,
    });

    expect(results).toEqual([
      { model: "slow-model", outcome: "slow", latencyMs: 20_000 },
      { model: "fast-model", outcome: "ok", latencyMs: 2_000, temperature: 1 },
      { model: "broken-model", outcome: "invalid-response", latencyMs: 0 },
    ]);
  });

  it("stops after a refused key instead of sending every further request", async () => {
    const probed: string[] = [];
    const results = await probeModels({
      models: ["first", "second", "third"],
      probe: async (model) => {
        probed.push(model);
        throw new TutorProviderError("credential-invalid");
      },
      temperatureOf: () => undefined,
      slowMs: 15_000,
      concurrency: 1,
    });

    expect(probed).toEqual(["first"]);
    expect(results.map(({ outcome }) => outcome)).toEqual(["credential-invalid"]);
  });

  it("proposes to keep passing models, flags failing ones and suggests new ones as fallback only", () => {
    const results: readonly ProbeResult[] = [
      { model: "approved-model", outcome: "ok", latencyMs: 3_000 },
      { model: "vendor-small", outcome: "timeout", latencyMs: 30_000 },
      { model: "vendor-large", outcome: "slow", latencyMs: 16_000 },
      { model: "excluded-model", outcome: "ok", latencyMs: 1_000 },
      { model: "new-model", outcome: "ok", latencyMs: 1_000, temperature: 1 },
      { model: "broken-model", outcome: "rejected", latencyMs: 500 },
    ];
    const listed = results.map(({ model }) => model);

    const proposal = proposeModelList(results, curated, listed);

    expect(proposal).toEqual({
      keep: ["approved-model"],
      keepFallback: ["vendor-large"],
      failing: [{ model: "vendor-small", outcome: "timeout", latencyMs: 30_000 }],
      notOffered: ["gone-model"],
      newFallback: [{ model: "new-model", temperature: 1 }],
      approvedPassing: true,
    });
  });

  it("reports when no approved model passed and renders a fallback snippet to review", () => {
    const results: readonly ProbeResult[] = [
      { model: "approved-model", outcome: "timeout", latencyMs: 30_000 },
      { model: "new-model", outcome: "ok", latencyMs: 1_200, temperature: 1 },
    ];
    const proposal = proposeModelList(results, curated, ["approved-model", "new-model"]);

    const report = renderProbeReport(results, proposal, { date: "2026-12-21", origin: "file", skipped: ["text-embedding-1"] });

    expect(proposal.approvedPassing).toBe(false);
    expect(report).toContain("| approved-model | timeout | 30.0 s |  |");
    expect(report).toContain("| new-model | ok | 1.2 s | 1 |");
    expect(report).toContain("**No approved model passed: Automatic uses a substitute or is unavailable.**");
    expect(report).toContain("- Not probed (no chat model or over the limit): text-embedding-1");
    expect(report).toContain("  - model: new-model\n    tier: fallback\n    temperature: 1\n");
    expect(report).not.toContain("tier: approved");
  });
});
