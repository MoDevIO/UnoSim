import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseTutorQualityCliArgs, runTutorQualityCli } from "../../../../../scripts/tutor-quality-real-provider-eval";

/** `--provider`: an approval holds for one provider, so a comparison must be able to address each (ADR 0014). */

const REQUIRED = ["--model", "vendor/pilot", "--output-dir", "/tmp/tq"];

describe("Tutor Quality CLI provider", () => {
  let outputDir: string;
  beforeEach(async () => { outputDir = await mkdtemp(path.join(os.tmpdir(), "unosim-tq-provider-")); });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await rm(outputDir, { recursive: true, force: true });
  });

  /** Runs the CLI against a refusing network and returns the addresses it asked and the provider it reported. */
  async function run(provider: readonly string[], environment: NodeJS.ProcessEnv = {}) {
    const requests: { readonly origin: string; readonly authorization: string | null }[] = [];
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      requests.push({ origin: new URL(url).origin, authorization: new Headers(init?.headers).get("authorization") });
      return new Response("{}", { status: 401 });
    });
    const { report } = await runTutorQualityCli(
      [...provider, "--model", "vendor/pilot", "--output-dir", outputDir, "--credential-env", "TEST_TUTOR_CREDENTIAL", "--case", "TQ-SEM-001"],
      {
        cwd: process.cwd(),
        environment: { TEST_TUTOR_CREDENTIAL: "secret-value", ...environment },
        git: { sha: "a".repeat(40), trackedClean: true, relevantUntrackedClean: true },
      },
    );
    return { requests, report };
  }

  it("reads a known provider and names the known ones for an unknown value", () => {
    expect(parseTutorQualityCliArgs(["--provider", "openrouter", ...REQUIRED]).provider).toBe("openrouter");
    expect(parseTutorQualityCliArgs(REQUIRED).provider).toBeUndefined();
    expect(() => parseTutorQualityCliArgs(["--provider", "https://evil.example", ...REQUIRED])).toThrow(/--provider must be one of .*openrouter/);
  });

  it("sends the key only to the named provider and reports it", async () => {
    const { requests, report } = await run(["--provider", "openrouter"], { UNOSIM_LLM_BASE_URL: "https://kiconnect.example/v1" });
    expect(requests.length).toBeGreaterThan(0);
    expect(new Set(requests.map(({ origin }) => origin))).toEqual(new Set(["https://openrouter.ai"]));
    expect(requests[0]!.authorization).toBe("Bearer secret-value");
    expect(report.providerId).toBe("openrouter");
    expect(JSON.stringify(report)).not.toContain("secret-value");
  });

  it("keeps KI:connect as the default", async () => {
    const { requests, report } = await run([]);
    expect(requests.length).toBeGreaterThan(0);
    expect(requests.some(({ origin }) => origin === "https://openrouter.ai")).toBe(false);
    expect(report.providerId).toBe("kiconnect");
  });
});
