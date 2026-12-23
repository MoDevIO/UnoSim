/**
 * Runs the Tutor model check several times against KI:connect (ADR 0013). It shows whether the check separates
 * models whose TUT-07 result is known; run it again whenever the tasks or the rules change.
 *
 *   npm run tutor:calibrate-check -- --pass <model> --fail <model> --runs 5
 *
 * The key comes from UNOSIM_TUTOR_EVAL_CREDENTIAL. One run sends up to eleven requests per model.
 */
import {
  checkModel,
  MODEL_CHECK_MAX_REQUESTS,
  MODEL_CHECK_VERSION,
} from "../server/services/tutor/model-check";
import { KiconnectProvider } from "../server/services/tutor/kiconnect-provider";
import { TutorProviderError } from "../server/services/tutor/llm-provider";
import { createTutorService } from "../server/services/tutor/tutor-service-factory";

/** At most this share of the runs may end with the other verdict. */
const TOLERATED_SHARE = 0.2;

function optionsOf(argv: readonly string[]) {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) values.set(argv[index] ?? "", argv[index + 1] ?? "");
  const list = (name: string) => (values.get(name) ?? "").split(",").filter(Boolean);
  return {
    expectations: [
      ...list("--pass").map((model) => ({ model, passes: true })),
      ...list("--fail").map((model) => ({ model, passes: false })),
    ],
    runs: Number(values.get("--runs") ?? 5),
  };
}

async function main(): Promise<number> {
  const { expectations, runs } = optionsOf(process.argv.slice(2));
  const credential = process.env.UNOSIM_TUTOR_EVAL_CREDENTIAL;
  if (!credential || expectations.length === 0 || !Number.isInteger(runs) || runs < 1) {
    console.error("Set UNOSIM_TUTOR_EVAL_CREDENTIAL and name models with --pass and --fail.");
    return 2;
  }
  console.log(`Model check version ${MODEL_CHECK_VERSION}: at most ${expectations.length * runs * MODEL_CHECK_MAX_REQUESTS} requests`);
  const service = createTutorService(new KiconnectProvider());
  let calibrated = true;
  for (const { model, passes } of expectations) {
    let asExpected = 0;
    for (let run = 1; run <= runs; run++) {
      let requests = 0;
      const verdict = await checkModel({ service, model, credential, onProgress: ({ done }) => { requests = done; } });
      if (verdict.passed === passes) asExpected++;
      const outcome = verdict.passed ? "passed" : `failed (${verdict.reason})`;
      console.log(`${model} run ${run}: ${outcome}, ${requests} requests`);
    }
    const accepted = runs - asExpected <= runs * TOLERATED_SHARE;
    calibrated &&= accepted;
    console.log(`${model}: expected to ${passes ? "pass" : "fail"}, ${asExpected} of ${runs} runs did${accepted ? "" : " - NOT CALIBRATED"}`);
  }
  return calibrated ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  // Only the error kind: a message could carry provider text.
  console.error(`Calibration stopped: ${error instanceof TutorProviderError ? error.kind : "unexpected error"}`);
  process.exitCode = 2;
}
