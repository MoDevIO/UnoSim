import { EventEmitter } from "node:events";
import type { Request, Response } from "express";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { config } from "../../../server/config";
import { bindRequestAbortSignal } from "../../../server/routes/tutor-route-helpers";

function fakeResponse() {
  const res = new EventEmitter() as EventEmitter & { headersSent: boolean; writableEnded: boolean; destroyed: boolean; statusCode?: number; body?: unknown; setHeader: () => void; status: (code: number) => unknown; json: (body: unknown) => void };
  res.headersSent = false;
  res.writableEnded = false;
  res.destroyed = false;
  res.setHeader = () => {};
  res.status = (code) => { res.statusCode = code; return res; };
  res.json = (body) => { res.body = body; res.headersSent = true; res.writableEnded = true; res.emit("finish"); };
  return res;
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("Tutor request deadline", () => {
  it("answers 504 and cancels the request when the whole request takes longer than the provider timeout", () => {
    const req = Object.assign(new EventEmitter(), { destroyed: false, complete: true }) as unknown as Request;
    const res = fakeResponse();
    const signal = bindRequestAbortSignal(req, res as unknown as Response);

    vi.advanceTimersByTime(config.tutor.timeoutMs - 1);
    expect(signal.aborted).toBe(false);
    expect(res.statusCode).toBeUndefined();

    vi.advanceTimersByTime(2);
    expect(signal.aborted).toBe(true);
    expect(res.statusCode).toBe(504);
    expect(res.body).toMatchObject({ error: { code: "PROVIDER_TIMEOUT" } });
  });

  it("does nothing once the response is finished", () => {
    const req = Object.assign(new EventEmitter(), { destroyed: false, complete: true }) as unknown as Request;
    const res = fakeResponse();
    const signal = bindRequestAbortSignal(req, res as unknown as Response);

    res.writableEnded = true;
    res.emit("finish");
    vi.advanceTimersByTime(config.tutor.timeoutMs * 2);

    expect(signal.aborted).toBe(false);
    expect(res.statusCode).toBeUndefined();
  });
});
