import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  checkModel,
  MODEL_CHECK_MAX_REQUESTS,
  MODEL_CHECK_TASKS,
  MODEL_CHECK_VERSION,
} from "../../../../server/services/tutor/model-check";
import { TUTOR_MODEL_CHECK_MAX_REQUESTS } from "../../../../shared/tutor";
import { MODEL_CHECK_TTL_MS, ModelCheckStore } from "../../../../server/services/tutor/model-check-store";
import { TutorProviderError, type TutorProviderErrorKind } from "../../../../server/services/tutor/llm-provider";
import { currentTutorLanguage, withTutorLanguage } from "../../../../server/services/tutor/tutor-language";

const MODEL = "vendor-model";
const right = (index: number) => (MODEL_CHECK_TASKS[index]?.correct ? 5 : 1);
const wrong = (index: number) => (MODEL_CHECK_TASKS[index]?.correct ? 2 : 4);

/** A service whose rating of each task is decided by `rate(task index, attempt)`; attempts count from 0. */
function serviceWith(rate: (task: number, attempt: number) => number | undefined | TutorProviderError) {
  const attempts = new Map<number, number>();
  return {
    getAvailableModels: vi.fn().mockResolvedValue([MODEL]),
    generateQuestion: vi.fn().mockResolvedValue({ model: MODEL, result: { question: "Frage?" } }),
    generateDialogResponse: vi.fn(async (_sketch: string, _history: unknown, question: string, answer: string) => {
      const task = MODEL_CHECK_TASKS.findIndex((entry) => entry.question === question && entry.answer === answer);
      const attempt = attempts.get(task) ?? 0;
      attempts.set(task, attempt + 1);
      const rating = rate(task, attempt);
      if (rating instanceof TutorProviderError) throw rating;
      return { model: MODEL, result: { question: "Weiter?", answerRating: rating } };
    }),
  };
}

const run = (service: object, extra: object = {}) =>
  checkModel({ service: service as never, model: MODEL, credential: "secret", ...extra });
const requestsOf = (service: ReturnType<typeof serviceWith>) =>
  service.generateQuestion.mock.calls.length + service.generateDialogResponse.mock.calls.length;

describe("Tutor model check (ADR 0013)", () => {
  it("has three right and three wrong answers", () => {
    expect(MODEL_CHECK_TASKS.map(({ correct }) => correct).sort()).toEqual([false, false, false, true, true, true]);
  });

  it("passes a model that rates every task as expected, with one request per step", async () => {
    const service = serviceWith(right);
    const onProgress = vi.fn();
    await expect(run(service, { onProgress })).resolves.toEqual({ passed: true });
    expect(requestsOf(service)).toBe(7);
    expect(onProgress.mock.calls.map(([progress]) => progress.done)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    expect(onProgress).toHaveBeenLastCalledWith({ done: 7, total: 7 });
  });

  it("repeats two missed tasks twice each and stays within the announced maximum", async () => {
    const service = serviceWith((task, attempt) => (task < 2 && attempt === 0 ? wrong(task) : right(task)));
    const onProgress = vi.fn();
    await expect(run(service, { onProgress })).resolves.toEqual({ passed: true });
    expect(requestsOf(service)).toBe(MODEL_CHECK_MAX_REQUESTS);
    // The number the learner sees before starting a check.
    expect(TUTOR_MODEL_CHECK_MAX_REQUESTS).toBe(MODEL_CHECK_MAX_REQUESTS);
    expect(onProgress).toHaveBeenLastCalledWith({ done: 11, total: 11 });
  });

  it("fails when a repeated task is missed again", async () => {
    const service = serviceWith((task, attempt) => (task === 0 && attempt !== 1 ? wrong(task) : right(task)));
    await expect(run(service)).resolves.toEqual({ passed: false, reason: "subject" });
  });

  it("fails at the third missed task without further requests", async () => {
    const service = serviceWith(() => 4);
    await expect(run(service)).resolves.toEqual({ passed: false, reason: "subject" });
    expect(requestsOf(service)).toBe(7);
    const undecided = serviceWith(() => 3);
    await expect(run(undecided)).resolves.toEqual({ passed: false, reason: "subject" });
    expect(requestsOf(undecided)).toBe(4);
  });

  it.each<TutorProviderErrorKind>(["invalid-response", "model-rejected-request", "provider-timeout"])("counts %s against the model", async (kind) => {
    const technical = serviceWith(right);
    technical.generateQuestion.mockRejectedValue(new TutorProviderError(kind));
    await expect(run(technical)).resolves.toEqual({ passed: false, reason: "technical" });
    expect(requestsOf(technical)).toBe(1);
    await expect(run(serviceWith(() => new TutorProviderError(kind)))).resolves.toEqual({ passed: false, reason: "subject" });
  });

  it.each<TutorProviderErrorKind>(["credential-invalid", "rate-limited", "provider-unavailable", "model-unavailable"])("has no result after %s", async (kind) => {
    const service = serviceWith((task) => (task === 3 ? new TutorProviderError(kind) : right(task)));
    await expect(run(service)).rejects.toMatchObject({ kind });
  });

  it("never judges another model in place of one that is not offered", async () => {
    const service = serviceWith(right);
    service.getAvailableModels.mockResolvedValue(["other-model"]);
    await expect(run(service)).rejects.toMatchObject({ kind: "model-unavailable" });
    expect(requestsOf(service)).toBe(0);
  });

  it("stops without a result when the request is aborted", async () => {
    const controller = new AbortController();
    const service = serviceWith((task) => {
      if (task === 1) controller.abort();
      return right(task);
    });
    await expect(run(service, { signal: controller.signal })).rejects.toMatchObject({ name: "AbortError" });
    expect(requestsOf(service)).toBe(3);
  });

  it("runs in German whatever language the learner uses", async () => {
    const languages: string[] = [];
    const service = serviceWith((task) => {
      languages.push(currentTutorLanguage());
      return right(task);
    });
    await withTutorLanguage("en", () => run(service));
    expect(new Set(languages)).toEqual(new Set(["de"]));
  });
});

describe("Tutor model check store (ADR 0013)", () => {
  let directory: string;
  let file: string;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(tmpdir(), "unosim-model-checks-"));
    file = path.join(directory, "tutor", "model-checks.json");
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  it("keeps the latest result per provider and model across a restart", async () => {
    const store = new ModelCheckStore(file, undefined, () => 1_000);
    await store.record("kiconnect", MODEL, { passed: false, reason: "subject" });
    await store.record("kiconnect", MODEL, { passed: true });
    await store.record("other", MODEL, { passed: false, reason: "technical" });

    const restarted = new ModelCheckStore(file, undefined, () => 2_000);
    await restarted.load();
    expect(restarted.resultOf("kiconnect", MODEL)).toEqual({
      provider: "kiconnect", model: MODEL, checkVersion: MODEL_CHECK_VERSION, checkedAt: 1_000, passed: true,
    });
    expect(restarted.resultOf("other", MODEL)).toMatchObject({ passed: false, reason: "technical" });
    expect(restarted.resultOf("kiconnect", "unchecked")).toBeUndefined();
  });

  it("forgets a result after 30 days", async () => {
    let now = 0;
    const store = new ModelCheckStore(file, undefined, () => now);
    await store.record("kiconnect", MODEL, { passed: true });
    now = MODEL_CHECK_TTL_MS - 1;
    expect(store.resultOf("kiconnect", MODEL)).toBeDefined();
    now = MODEL_CHECK_TTL_MS;
    expect(store.resultOf("kiconnect", MODEL)).toBeUndefined();
  });

  it("ignores results of another check version and malformed entries", async () => {
    const good = { provider: "kiconnect", model: MODEL, checkVersion: MODEL_CHECK_VERSION, checkedAt: 1, passed: true };
    const store = new ModelCheckStore(file, undefined, () => 2);
    await store.record("kiconnect", "seed", { passed: true });
    await writeFile(file, JSON.stringify({
      version: 1,
      results: [good, { ...good, model: "older", checkVersion: MODEL_CHECK_VERSION + 1 }, { ...good, model: "future", checkedAt: 9 }, { model: 3 }],
    }));
    const restarted = new ModelCheckStore(file, undefined, () => 2);
    await restarted.load();
    expect(restarted.resultOf("kiconnect", MODEL)).toBeDefined();
    expect(restarted.resultOf("kiconnect", "older")).toBeUndefined();
    expect(restarted.resultOf("kiconnect", "future")).toBeUndefined();
  });

  it("starts empty without a file and warns about an unreadable one", async () => {
    const logger = { warn: vi.fn() };
    const store = new ModelCheckStore(file, logger);
    await store.load();
    expect(logger.warn).not.toHaveBeenCalled();
    await store.record("kiconnect", MODEL, { passed: true });
    await writeFile(file, "not json");
    await new ModelCheckStore(file, logger).load();
    expect(logger.warn).toHaveBeenCalledOnce();
  });

  it("stores nothing but the facts named in the ADR", async () => {
    await new ModelCheckStore(file, undefined, () => 5).record("kiconnect", MODEL, { passed: true });
    expect(JSON.parse(await readFile(file, "utf8"))).toEqual({
      version: 1,
      results: [{ provider: "kiconnect", model: MODEL, checkVersion: MODEL_CHECK_VERSION, checkedAt: 5, passed: true }],
    });
  });
});
