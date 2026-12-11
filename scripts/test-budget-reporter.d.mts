/**
 * Type declaration for the Vitest budget reporter (scripts/test-budget-reporter.mjs).
 * Only the reporter hooks used by Vitest and the tests are declared.
 */
export default class TestBudgetReporter {
  startedAt: number;
  tests: Array<{
    name: string;
    file: string;
    durationMs: number;
    state: string;
  }>;
  constructor();
  onTestCaseResult(testCase: unknown): void;
  onTestRunEnd(testModules: readonly unknown[], unhandledErrors: readonly unknown[], reason: string): void;
}
