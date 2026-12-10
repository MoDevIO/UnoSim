import express from "express";
import helmet from "helmet";
import http from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it } from "vitest";
import { contentSecurityPolicyDirectives } from "../../../server/security/content-security-policy";

let server: http.Server | undefined;

async function policyFor(nodeEnv: string, hostHeader?: string): Promise<Map<string, string[]>> {
  const app = express();
  app.use(helmet({ frameguard: false, contentSecurityPolicy: { directives: contentSecurityPolicyDirectives(nodeEnv, ["'self'"]) } }));
  app.get("/", (_req, res) => res.send("ok"));
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server!.once("listening", resolve));
  const { port } = server.address() as AddressInfo;
  const header = await new Promise<string>((resolve, reject) => {
    http.get({ host: "127.0.0.1", port, path: "/", headers: { Host: hostHeader ?? `127.0.0.1:${port}` } }, (response) => {
      response.resume();
      resolve(String(response.headers["content-security-policy"]));
    }).on("error", reject);
  });
  return new Map(header.split(";").map((directive) => {
    const [name, ...values] = directive.trim().split(/\s+/);
    return [name, values] as [string, string[]];
  }));
}

afterEach(async () => {
  if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  server = undefined;
});

describe("Content Security Policy", () => {
  it("allows scripts only from the origin and blob workers outside development", async () => {
    for (const nodeEnv of ["production", "test"]) {
      const directives = await policyFor(nodeEnv);
      expect(directives.get("script-src")).toEqual(["'self'", "blob:"]);
      await new Promise<void>((resolve) => server!.close(() => resolve()));
      server = undefined;
    }
  });

  it("restricts connections to the origin and the WebSocket of the serving host", async () => {
    const directives = await policyFor("production", "unosim.example:8443");

    expect(directives.get("connect-src")).toEqual(["'self'", "ws://unosim.example:8443", "wss://unosim.example:8443"]);
  });

  it("does not let a Host header inject a CSP source", async () => {
    const directives = await policyFor("production", "evil.example; script-src *");
    const connect = directives.get("connect-src") ?? [];

    expect(connect).toEqual(["'self'", "'self'", "'self'"]);
  });

  it("keeps inline and eval scripts and any WebSocket host in development", async () => {
    const directives = await policyFor("development");

    expect(directives.get("script-src")).toEqual(["'self'", "'unsafe-inline'", "'unsafe-eval'", "blob:"]);
    expect(directives.get("connect-src")).toEqual(["'self'", "ws:", "wss:"]);
  });
});
