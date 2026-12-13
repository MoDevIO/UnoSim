/**
 * global-teardown.ts
 *
 * Playwright global teardown: in CI, or with LEAK_CHECK=1, runs check-leaks.sh
 * to catch compiler processes that survived the test run.
 *
 * The race-condition summary and its threshold belong to
 * race-condition-reporter.ts: Playwright calls this teardown before the
 * reporters' onEnd, so the teardown never sees the run's result.
 */

import { existsSync } from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";

const LEAK_CHECK_SCRIPT = join(process.cwd(), "check-leaks.sh");
const SAFE_PATH = "/bin:/usr/bin";

async function globalTeardown(): Promise<void> {
  runLeakCheckIfEnabled();
}

function runLeakCheckIfEnabled(): void {
  const shouldRunLeakCheck =
    process.env.CI === "true" ||
    process.env.CI === "1" ||
    process.env.LEAK_CHECK === "1";

  if (!shouldRunLeakCheck || !existsSync(LEAK_CHECK_SCRIPT)) {
    return;
  }

  console.log("\n  🔍  Running compiler-process leak check…");

  try {
    const output = execFileSync("/bin/bash", [LEAK_CHECK_SCRIPT, "--cleanup"], {
      encoding: "utf8",
      timeout: 15_000,
      env: { PATH: SAFE_PATH },
    });

    for (const line of output.split("\n")) {
      console.log("  " + line);
    }
  } catch (err: any) {
    const output: string = err.stdout ?? "";
    const stderr: string = err.stderr ?? "";
    for (const line of (output + stderr).split("\n")) {
      console.log("  " + line);
    }
    // Playwright overwrites process.exitCode with its own result; only a thrown error fails the run.
    throw new Error("check-leaks.sh reported leaked compiler processes (see the output above)", { cause: err });
  }
}

export default globalTeardown;
