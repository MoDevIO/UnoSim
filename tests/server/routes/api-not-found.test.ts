import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { registerApiNotFound } from "../../../server/routes/api-not-found";

let server: http.Server;

async function get(path: string): Promise<{ status: number; type: string | null; text: string }> {
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${path}`);
  return { status: response.status, type: response.headers.get("content-type"), text: await response.text() };
}

beforeEach(async () => {
  const app = express();
  app.get("/api/known", (_req, res) => res.json({ ok: true }));
  registerApiNotFound(app);
  // Stands in for the static client fallback of server/vite.ts.
  app.use("*", (_req, res) => res.type("html").send("<!doctype html><title>UnoSim</title>"));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe("unknown API paths", () => {
  it("answer 404 with a JSON error instead of the app page", async () => {
    const result = await get("/api/does-not-exist");

    expect(result.status).toBe(404);
    expect(result.type).toContain("application/json");
    expect(JSON.parse(result.text)).toEqual({ error: { code: "NOT_FOUND", message: "Unknown API endpoint" } });
  });

  it("do not shadow existing API routes", async () => {
    expect(await get("/api/known")).toMatchObject({ status: 200 });
  });

  it("leave pages outside /api to the client fallback", async () => {
    const result = await get("/some/page");

    expect(result.status).toBe(200);
    expect(result.type).toContain("text/html");
  });
});
