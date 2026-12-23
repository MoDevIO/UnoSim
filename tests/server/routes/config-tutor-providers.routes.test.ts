import express from "express";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { registerConfigRoutes } from "../../../server/routes/config.routes";

let server: http.Server | undefined;
afterEach(() => new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve())));

it("names the offered Tutor providers without their addresses (ADR 0013)", async () => {
  const app = express();
  registerConfigRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server?.once("listening", resolve));

  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/config`);
  const body = await response.json() as { tutor: unknown; tutorProviders: unknown };

  expect(body.tutorProviders).toEqual([
    { id: "kiconnect", name: "KI:connect.nrw", termsUrl: "https://kiconnect.nrw" },
    { id: "openrouter", name: "OpenRouter", termsUrl: "https://openrouter.ai/terms", broker: true },
  ]);
  expect(body.tutor).toEqual({ provider: "kiconnect" });
});
