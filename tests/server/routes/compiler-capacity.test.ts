import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerCompilerRoutes } from "../../../server/routes/compiler.routes";
import { CompileCapacityError } from "../../../server/services/compilation-worker-pool";

let server: http.Server | undefined;

afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

describe("/api/compile at compile capacity", () => {
  it("answers 503 SYSTEM_BUSY with Retry-After instead of a generic failure", async () => {
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.locals.unosimIdentity = { subject: "student-a", roles: ["user"] };
      next();
    });
    registerCompilerRoutes(app, {
      compiler: { compile: vi.fn().mockRejectedValue(new CompileCapacityError("Compile queue full")), tracksCompileMetrics: true },
      compilationCache: new Map(),
      hashCode: (code: string) => code,
      CACHE_TTL: 0,
      logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));

    const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/compile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "void setup(){} void loop(){}" }),
    });

    expect(response.status).toBe(503);
    expect(response.headers.get("retry-after")).toBe("5");
    expect(await response.json()).toMatchObject({ error: { code: "SYSTEM_BUSY", retryAfterSeconds: 5 } });
  });

  it("aborts the compile signal when the client closes the connection before the answer", async () => {
    const app = express();
    app.use(express.json());
    app.use((_req, res, next) => {
      res.locals.unosimIdentity = { subject: "student-a", roles: ["user"] };
      next();
    });
    let signalSeen: AbortSignal | undefined;
    let compileStarted!: () => void;
    const started = new Promise<void>((resolve) => (compileStarted = resolve));
    const compile = vi.fn(
      (_code: string, _headers?: unknown, _tempRoot?: string, _options?: unknown, signal?: AbortSignal) => {
        signalSeen = signal;
        compileStarted();
        return new Promise<never>(() => undefined); // never answers
      },
    );
    registerCompilerRoutes(app, {
      compiler: { compile: compile as never, tracksCompileMetrics: true },
      compilationCache: new Map(),
      hashCode: (code: string) => code,
      CACHE_TTL: 0,
      logger: { info: vi.fn(), debug: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    });
    server = app.listen(0, "127.0.0.1");
    await new Promise<void>((resolve) => server!.once("listening", resolve));

    const controller = new AbortController();
    const request = fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/compile`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "void setup(){} void loop(){}" }),
      signal: controller.signal,
    }).catch(() => undefined);
    await started;
    expect(signalSeen?.aborted).toBe(false);

    controller.abort();
    await request;
    await vi.waitFor(() => expect(signalSeen?.aborted).toBe(true));
  });
});
