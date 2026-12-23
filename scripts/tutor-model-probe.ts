/**
 * Probes every chat model the provider lists with one real Tutor question and proposes changes to the curated
 * model list (ADR 0012, P5). It makes real provider calls, one or two per model; it is not part of the test suite.
 *
 *   set -a; . ./.env.local; set +a
 *   npm run tutor:probe -- --models-file ../UnoSim-Examples/tutor/models.yaml
 *
 * `--provider <id>` probes another provider with a key of that provider, also one that is not released yet
 * (ADR 0013). A pass is what its release needs. The curated list then holds the entries for that provider only
 * (ADR 0014).
 *
 * Exit code 0: an approved model passed. 1: none did. 2: the run could not start or the key was refused.
 * The key is read from an environment variable and never printed.
 */
import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { parse as parseYaml } from "yaml";
import { CuratedModelSource } from "../server/services/tutor/curated-model-source";
import { curatedTemperatureFor, NO_CURATED_MODELS, parseCuratedModelsFile, type CuratedModels } from "../server/services/tutor/curated-models";
import { KiconnectProvider } from "../server/services/tutor/kiconnect-provider";
import { TutorProviderError } from "../server/services/tutor/llm-provider";
import { ModelCatalog } from "../server/services/tutor/model-catalog";
import { manualTutorModels } from "../server/services/tutor/model-preference";
import { TUTOR_TEMPERATURE, tutorTemperatureFor, type LearnedTemperatures } from "../server/services/tutor/model-profile";
import { knownTutorProvider } from "../server/services/tutor/provider-definitions";
import { DEFAULT_TUTOR_PROVIDER, TUTOR_PROVIDER_IDS, type TutorProviderId } from "../shared/tutor-providers";
import { createTutorService } from "../server/services/tutor/tutor-service-factory";
import {
  probeModels,
  proposeModelList,
  renderProbeReport,
  STOPPING_OUTCOMES,
} from "../tools/tutor-evaluation/model-probe";

const SKETCH = `const int LED = 13;

void setup() {
  pinMode(LED, OUTPUT);
}

void loop() {
  digitalWrite(LED, HIGH);
  delay(500);
  digitalWrite(LED, LOW);
  delay(500);
}
`;

interface Options {
  readonly provider: string;
  readonly modelsFile: string;
  readonly credentialEnv: string;
  readonly only: readonly string[];
  readonly maxModels: number;
  readonly concurrency: number;
  readonly slowMs: number;
  readonly out: string;
}

function parseOptions(argv: readonly string[]): Options {
  const values = new Map<string, string>();
  for (let index = 0; index < argv.length; index += 2) values.set(argv[index] ?? "", argv[index + 1] ?? "");
  return {
    provider: values.get("--provider") ?? DEFAULT_TUTOR_PROVIDER,
    modelsFile: path.resolve(values.get("--models-file") ?? "../UnoSim-Examples/tutor/models.yaml"),
    credentialEnv: values.get("--credential-env") ?? "UNOSIM_TUTOR_EVAL_CREDENTIAL",
    only: (values.get("--only") ?? "").split(",").filter(Boolean),
    maxModels: Number(values.get("--max-models") ?? 40),
    concurrency: Number(values.get("--concurrency") ?? 3),
    slowMs: Number(values.get("--slow-ms") ?? 15_000),
    out: path.resolve(values.get("--out") ?? "temp/tutor-model-probe"),
  };
}

/** The provider's curated list from the given file, else the list the server would use without one. */
async function curatedList(file: string, provider: TutorProviderId): Promise<{ readonly curated: CuratedModels; readonly origin: "file" | CuratedModels["origin"] }> {
  if (existsSync(file)) {
    const entries = parseCuratedModelsFile(parseYaml(await readFile(file, "utf8"), { schema: "core", uniqueKeys: true }), provider);
    return { curated: { origin: "examples", entries }, origin: "file" };
  }
  const curated = (provider === DEFAULT_TUTOR_PROVIDER ? new CuratedModelSource() : NO_CURATED_MODELS).current();
  return { curated, origin: curated.origin };
}

async function main(): Promise<number> {
  const options = parseOptions(process.argv.slice(2));
  const credential = process.env[options.credentialEnv];
  const definition = knownTutorProvider(options.provider);
  if (!definition) {
    console.error(`Unknown provider. Use one of ${TUTOR_PROVIDER_IDS.join(", ")}.`);
    return 2;
  }
  if (!credential) {
    console.error(`Set ${options.credentialEnv} to a key of ${definition.name} (for example from .env.local).`);
    return 2;
  }
  const { curated, origin } = await curatedList(options.modelsFile, definition.id);
  // The provider reads curated temperatures from its source; load it before the first request.
  const source = new CuratedModelSource({ load: async () => ({ status: "valid", entries: curated.entries }) });
  await source.refresh();
  const temperatures: LearnedTemperatures = new Map();
  const provider = new KiconnectProvider(new ModelCatalog(), source, undefined, { definition, temperatures });
  const service = createTutorService(provider);

  const listed = await provider.listModels(credential);
  const chatModels = manualTutorModels(listed).filter((model) => options.only.length === 0 || options.only.includes(model));
  const models = chatModels.slice(0, options.maxModels);
  const skipped = listed.filter((model) => !models.includes(model) && (options.only.length === 0 || options.only.includes(model)));
  console.log(`Probing ${models.length} of ${listed.length} listed models against ${definition.baseUrl} …`);

  const results = await probeModels({
    models,
    probe: async (model) => {
      await service.generateQuestion(SKETCH, credential, model);
    },
    temperatureOf: (model) => {
      const temperature = tutorTemperatureFor(model, curatedTemperatureFor(model, curated));
      return temperature === TUTOR_TEMPERATURE ? undefined : temperature;
    },
    slowMs: options.slowMs,
    concurrency: options.concurrency,
  });
  const proposal = proposeModelList(results, curated, listed);
  const report = renderProbeReport(results, proposal, { date: new Date().toISOString().slice(0, 10), origin, skipped });

  await mkdir(options.out, { recursive: true });
  await writeFile(path.join(options.out, "report.md"), report);
  await writeFile(path.join(options.out, "report.json"), `${JSON.stringify({ listed, results, proposal }, null, 2)}\n`);
  console.log(report);
  console.log(`Report: ${path.join(options.out, "report.md")}`);

  if (results.some(({ outcome }) => STOPPING_OUTCOMES.has(outcome))) return 2;
  return proposal.approvedPassing ? 0 : 1;
}

try {
  process.exitCode = await main();
} catch (error) {
  // Only the error kind: a message could carry provider text.
  const kind = error instanceof TutorProviderError ? error.kind : "unexpected error";
  console.error(`Probe failed: ${kind}`);
  process.exitCode = 2;
}
