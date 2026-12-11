import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { CompilationResult } from "@shared/compilation-result";

const { FakeWorker, fakeWorkers } = vi.hoisted(() => {
  type Handler = (value: unknown) => void;
  const instances: FakeWorkerControl[] = [];

  class FakeWorker {
    private readonly handlers = new Map<string, Set<Handler>>();
    readonly postMessage = vi.fn();
    readonly terminate = vi.fn().mockResolvedValue(0);

    constructor() {
      instances.push(this);
    }

    on(event: string, handler: Handler): this {
      const handlers = this.handlers.get(event) ?? new Set<Handler>();
      handlers.add(handler);
      this.handlers.set(event, handlers);
      return this;
    }

    off(event: string, handler: Handler): this {
      this.handlers.get(event)?.delete(handler);
      return this;
    }

    emit(event: string, value: unknown): void {
      for (const handler of [...(this.handlers.get(event) ?? [])]) {
        handler(value);
      }
    }
  }

  return { FakeWorker, fakeWorkers: instances };
});

vi.mock("node:worker_threads", () => ({
  Worker: FakeWorker,
}));

vi.mock("node:fs", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs")>();
  return {
    ...actual,
    existsSync: () => true,
    default: { ...actual, existsSync: () => true },
  };
});

vi.mock("@shared/logger", () => ({
  Logger: class {
    info() {}
    debug() {}
    warn() {}
    error() {}
  },
}));

import { CompilationWorkerPool, CompileAbortedError } from "../../server/services/compilation-worker-pool";

const successfulResult: CompilationResult = {
  success: true,
  output: "compiled",
  errors: [],
  arduinoCliStatus: "success",
};

interface FakeWorkerControl {
  postMessage: ReturnType<typeof vi.fn>;
  terminate: ReturnType<typeof vi.fn>;
  emit: (event: string, value: unknown) => void;
}

function worker(workerIndex: number): FakeWorkerControl {
  const control = fakeWorkers[workerIndex];
  if (!control) throw new Error(`Fake worker ${workerIndex} was not created`);
  return control;
}

function ready(workerIndex: number): void {
  worker(workerIndex).emit("message", { type: "ready" });
}

function succeed(workerIndex: number): void {
  worker(workerIndex).emit("message", {
    type: "compile_result",
    payload: { result: successfulResult },
  });
}

describe("CompilationWorkerPool watchdog and cancellation", () => {
  const pools: CompilationWorkerPool[] = [];

  beforeEach(() => {
    fakeWorkers.length = 0;
  });

  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(pools.splice(0).map((pool) => pool.shutdown()));
  });

  function createPool(options: { taskTimeoutMs?: number; queueTimeoutMs?: number }): CompilationWorkerPool {
    const pool = new CompilationWorkerPool(1, options);
    pools.push(pool);
    ready(0);
    return pool;
  }

  it("terminates a hung worker after the deadline, rejects the task and serves the next one with a new worker", async () => {
    vi.useFakeTimers();
    const pool = new CompilationWorkerPool(2, { taskTimeoutMs: 5_000, queueTimeoutMs: 600_000 });
    pools.push(pool);
    ready(0);
    ready(1);
    const hung = pool.compile({ code: "hangs" }); // worker 0
    const outcome = hung.catch((error: unknown) => error);
    const other = pool.compile({ code: "other" }); // worker 1, answers in time
    await vi.advanceTimersByTimeAsync(1_000);
    succeed(1);
    await expect(other).resolves.toEqual(successfulResult);

    await vi.advanceTimersByTimeAsync(4_001);
    const error = await outcome;
    expect(error).toBeInstanceOf(Error);
    expect((error as Error).message.toLowerCase()).toContain("timeout");
    expect(worker(0).terminate).toHaveBeenCalledTimes(1);

    // The restart backoff passes; the replacement for slot 0 reports ready and takes the next compile.
    await vi.advanceTimersByTimeAsync(1_001);
    expect(fakeWorkers).toHaveLength(3);
    ready(2);
    // Worker 1 and the replacement are both free, so two compiles use both.
    const first = pool.compile({ code: "first" });
    const second = pool.compile({ code: "second" });
    expect(worker(2).postMessage).toHaveBeenCalledTimes(1);
    succeed(1);
    succeed(2);
    await expect(first).resolves.toEqual(successfulResult);
    await expect(second).resolves.toEqual(successfulResult);
  });

  it("does not terminate a worker that answers within the deadline", async () => {
    vi.useFakeTimers();
    const pool = createPool({ taskTimeoutMs: 5_000 });
    const running = pool.compile({ code: "quick" });
    await vi.advanceTimersByTimeAsync(4_000);
    succeed(0);
    await expect(running).resolves.toEqual(successfulResult);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(worker(0).terminate).not.toHaveBeenCalled();
  });

  it("never starts a waiting compile whose caller cancelled", async () => {
    const pool = createPool({});
    const running = pool.compile({ code: "running" });
    const controller = new AbortController();
    const waiting = pool.compile({ code: "cancelled" }, controller.signal);
    const outcome = waiting.catch((error: unknown) => error);

    controller.abort();
    expect(await outcome).toBeInstanceOf(CompileAbortedError);
    expect(pool.getStats().queuedTasks).toBe(0);

    succeed(0);
    await expect(running).resolves.toEqual(successfulResult);
    expect(worker(0).postMessage).toHaveBeenCalledTimes(1);
  });

  it("rejects an already cancelled compile without queueing it", async () => {
    const pool = createPool({});
    const controller = new AbortController();
    controller.abort();
    await expect(pool.compile({ code: "late" }, controller.signal)).rejects.toBeInstanceOf(CompileAbortedError);
    expect(worker(0).postMessage).not.toHaveBeenCalled();
  });
});
