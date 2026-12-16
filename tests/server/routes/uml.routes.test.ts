import express from "express";
import type { Server } from "node:http";
import { afterEach, describe, expect, it, vi } from "vitest";
import { registerUmlRoutes } from "../../../server/routes/uml.routes";
import { UmlRenderError } from "../../../server/services/tutor/uml/limits";
import { config } from "../../../server/config";
import { INPUT_LIMITS } from "../../../shared/input-limits";
import { codeActivityResponseSchema } from "../../../shared/code-activity";

let server: Server | undefined;
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

const SVG = { svg: '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"></svg>', width: 100, height: 100, bytes: 74, rendererRevision: "test-v1" };
const BLINK = "void setup() {\n  pinMode(LED, OUTPUT);\n}\nvoid loop() {\n  digitalWrite(LED, HIGH);\n}";
const SECRET_CODE = "SECRET_MARKER_42";

type Renderer = { available: () => Promise<boolean>; render: (source: string, kind: string, signal?: AbortSignal) => Promise<typeof SVG> };
async function fixture(options: { renderer?: Partial<Renderer>; rateLimiter?: { checkLimit: (id: string) => { allowed: true } | { allowed: false; retryAfter: number } } } = {}) {
  const sources: string[] = [];
  const renderer: Renderer = {
    available: async () => true,
    render: async (source) => {
      sources.push(source);
      return SVG;
    },
    ...options.renderer,
  };
  const logger = { warn: vi.fn(), error: vi.fn() };
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.use((_req, res, next) => {
    res.locals.unosimIdentity = { subject: "uml-route-owner", roles: ["user"] };
    next();
  });
  registerUmlRoutes(app, { renderer, logger, disableRateLimit: options.rateLimiter === undefined, rateLimiter: options.rateLimiter } as never);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server!.once("listening", resolve));
  const url = `http://127.0.0.1:${(server.address() as { port: number }).port}/api/uml/activity`;
  const post = async (body: unknown, init: RequestInit = {}) => {
    const response = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), ...init });
    return { status: response.status, headers: response.headers, body: await response.json() };
  };
  return { post, sources, logger, url };
}

describe("POST /api/uml/activity", () => {
  it("draws the sketch with the editor title and the Tutor's labels", async () => {
    const { post, sources } = await fixture();
    const response = await post({ code: `#define LED 13\n${BLINK}`, entryFile: "main.ino" });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "diagram", target: { kind: "sketch" }, image: { svg: SVG.svg } });
    expect(response.body.targets[0].target.kind).toBe("sketch");
    expect(sources[0].startsWith("@startuml")).toBe(true);
    expect(sources[0]).toContain("title Ablauf<U+003A> setup<U+0028><U+0029> und loop<U+0028><U+0029>");
    expect(sources[0]).toContain("[immer]");
    expect(sources[0]).not.toContain("Ausschnitt");
    expect(codeActivityResponseSchema.safeParse(response.body).success).toBe(true);
  });

  it("labels the diagram in English when asked to", async () => {
    const { post, sources } = await fixture();
    expect((await post({ code: BLINK, language: "en" })).status).toBe(200);
    expect(sources[0]).toContain("[always]");
    expect(sources[0]).toContain("Flow");
    expect(sources[0]).not.toContain("[immer]");
  });

  it("rejects an unknown language", async () => {
    const { post } = await fixture();
    expect(await post({ code: BLINK, language: "fr" })).toMatchObject({ status: 400, body: { error: { code: "INVALID_REQUEST" } } });
  });

  it("draws a function with an early return and its title", async () => {
    const { post, sources } = await fixture();
    const code = `int f(int a) {\n  if (a) { return 1; }\n  x();\n  return 2;\n}\n${BLINK}`;
    const response = await post({ code, target: { kind: "function", file: "sketch.ino", line: 1, name: "f" } });
    expect(response.status).toBe(200);
    expect(response.body.status).toBe("diagram");
    expect(sources[0]).toContain("title Ablauf<U+003A> f<U+0028><U+0029>");
    expect(sources[0].split("\n").filter((line) => line === "stop")).toHaveLength(2);
    expect(codeActivityResponseSchema.safeParse(response.body).success).toBe(true);
  });

  it("answers code that cannot be drawn without calling the renderer", async () => {
    const { post, sources } = await fixture();
    const code = "void setup() {}\nvoid loop() {\n  a();\n  switch (x) { case 1: break; }\n}";
    const response = await post({ code });
    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ status: "unsupported", problem: { reason: "unsupported-statement", statement: "switch", line: 4 } });
    expect(sources).toHaveLength(0);
    expect(codeActivityResponseSchema.safeParse(response.body).success).toBe(true);
  });

  it.each([
    ["missing code", {}],
    ["unknown field", { code: BLINK, extra: 1 }],
    ["unknown target kind", { code: BLINK, target: { kind: "class" } }],
    ["too long code", { code: "x".repeat(INPUT_LIMITS.compile.maxCodeChars + 1) }],
    ["header named like the entry file", { code: BLINK, entryFile: "a.ino", headers: [{ name: "a.ino", content: "int a();" }] }],
  ])("rejects an invalid body: %s", async (_name, body) => {
    const { post } = await fixture();
    const response = await post(body);
    expect(response).toMatchObject({ status: 400, body: { error: { code: "INVALID_REQUEST", message: "Invalid sketch or diagram target." } } });
  });

  it("answers 429 with Retry-After when the identity is over its limit", async () => {
    const { post } = await fixture({ rateLimiter: { checkLimit: () => ({ allowed: false, retryAfter: 7 }) } });
    const response = await post({ code: BLINK });
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("7");
    expect(response.body.error.code).toBe("RATE_LIMITED");
  });

  it("answers 503 when the renderer is not installed", async () => {
    const { post } = await fixture({ renderer: { available: async () => false } });
    expect(await post({ code: BLINK })).toMatchObject({
      status: 503,
      body: { error: { code: "RUNTIME_UNAVAILABLE", message: "The diagram renderer is not installed on this server." } },
    });
  });

  it.each(["render-queue-limit", "renderer-timeout"] as const)("answers 503 SYSTEM_BUSY for %s", async (kind) => {
    const { post } = await fixture({ renderer: { render: async () => { throw new UmlRenderError(kind); } } });
    const response = await post({ code: BLINK });
    expect(response.status).toBe(503);
    expect(response.body.error.code).toBe("SYSTEM_BUSY");
    expect(response.headers.get("retry-after")).toBe("5");
  });

  it("answers a drawing the renderer refuses as too large", async () => {
    const { post } = await fixture({ renderer: { render: async () => { throw new UmlRenderError("render-output-invalid"); } } });
    const response = await post({ code: BLINK });
    expect(response).toMatchObject({ status: 200, body: { status: "unsupported", problem: { reason: "too-large" } } });
    expect(codeActivityResponseSchema.safeParse(response.body).success).toBe(true);
  });

  it("answers 500 for a failed renderer and for any other error, without logging the code", async () => {
    for (const failure of [new UmlRenderError("renderer-failed"), new Error(`boom ${SECRET_CODE}`)]) {
      const { post, logger } = await fixture({ renderer: { render: async () => { throw failure; } } });
      const response = await post({ code: BLINK.replace("LED", SECRET_CODE) });
      expect(response).toMatchObject({ status: 500, body: { error: { code: "INTERNAL" } } });
      expect(JSON.stringify(logger.error.mock.calls)).not.toContain(SECRET_CODE);
      expect(JSON.stringify(response.body)).not.toContain(SECRET_CODE);
      await new Promise<void>((resolve) => server!.close(() => resolve()));
    }
  });

  it("passes an aborted signal to the renderer when the client leaves", async () => {
    let seen: AbortSignal | undefined;
    let started!: () => void;
    const reached = new Promise<void>((resolve) => { started = resolve; });
    const { url } = await fixture({
      renderer: {
        render: (_source, _kind, signal) => {
          seen = signal;
          started();
          return new Promise(() => {});
        },
      },
    });
    const controller = new AbortController();
    const pending = fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: BLINK }), signal: controller.signal }).catch(() => undefined);
    await reached;
    controller.abort();
    await pending;
    await vi.waitFor(() => expect(seen?.aborted).toBe(true));
  });

  it("needs no credential and returns neither proposal nor code", async () => {
    const { post } = await fixture();
    const response = await post({ code: BLINK.replace("LED", SECRET_CODE) });
    expect(response.status).toBe(200);
    expect(Object.keys(response.body).sort()).toEqual(["image", "status", "target", "targets"]);
    expect(JSON.stringify(response.body)).not.toContain(SECRET_CODE);
  });

  it("has no deadline of the Tutor: a render that waits in the queue longer is still answered", async () => {
    const tutor = config.tutor as { timeoutMs: number };
    const saved = tutor.timeoutMs;
    tutor.timeoutMs = 50;
    try {
      const { post } = await fixture({ renderer: { render: async () => { await new Promise((resolve) => setTimeout(resolve, 300)); return SVG; } } });
      expect(await post({ code: BLINK })).toMatchObject({ status: 200, body: { status: "diagram" } });
    } finally {
      tutor.timeoutMs = saved;
    }
  });
});
