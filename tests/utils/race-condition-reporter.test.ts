import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FullResult, TestCase, TestResult } from "@playwright/test/reporter";
import RaceConditionReporter from "../../e2e/race-condition-reporter";

const MARKER_LINE = "[RaceCondition] build directory vanished during link";

function testCase(title: string): TestCase {
  return {
    title,
    location: { file: "e2e/example.spec.ts", line: 1, column: 1 },
    titlePath: () => ["", "browser", "example.spec.ts", title],
    annotations: [],
  } as unknown as TestCase;
}

function testResult(status: TestResult["status"], stderr: string[] = [], retry = 0): TestResult {
  return { status, retry, stdout: [], stderr, attachments: [], errors: [] } as unknown as TestResult;
}

const passedRun = { status: "passed" } as FullResult;

describe("RaceConditionReporter", () => {
  let printed: string[];

  beforeEach(() => {
    printed = [];
    vi.spyOn(console, "log").mockImplementation((...args: unknown[]) => {
      printed.push(args.join(" "));
    });
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("fails the run when more race conditions than the threshold were detected", async () => {
    const reporter = new RaceConditionReporter({ threshold: 2 });
    for (const title of ["a", "b", "c"]) reporter.onTestEnd(testCase(title), testResult("passed", [MARKER_LINE]));

    await expect(reporter.onEnd(passedRun)).resolves.toEqual({ status: "failed" });
    expect(printed.join("\n")).toContain("THRESHOLD EXCEEDED: 3 race conditions > limit of 2");
  });

  it("leaves the status of the run alone up to the threshold", async () => {
    const reporter = new RaceConditionReporter({ threshold: 2 });
    for (const title of ["a", "b"]) reporter.onTestEnd(testCase(title), testResult("passed", [MARKER_LINE]));
    reporter.onTestEnd(testCase("quiet"), testResult("passed", ["no marker here"]));

    await expect(reporter.onEnd(passedRun)).resolves.toBeUndefined();
    expect(printed.join("\n")).toContain("Race conditions detected : 2");
  });

  it("marks a test with the marker that failed and then passed as flaky", async () => {
    const reporter = new RaceConditionReporter();
    const flaky = testCase("flaky");
    reporter.onTestEnd(flaky, testResult("failed", [], 0));
    reporter.onTestEnd(flaky, testResult("passed", [MARKER_LINE], 1));

    await expect(reporter.onEnd(passedRun)).resolves.toBeUndefined();
    expect(printed.join("\n")).toContain("Flaky (failed then passed) : 1");
    expect(flaky.annotations).toContainEqual(expect.objectContaining({ type: "STABILITY_WARNING" }));
  });
});
