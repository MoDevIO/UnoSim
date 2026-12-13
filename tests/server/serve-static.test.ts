import express from "express";
import fs from "node:fs";
import http from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { serveStatic } from "../../server/vite";

let server: http.Server;
let tempRoot: string;

async function get(urlPath: string): Promise<{ status: number; text: string }> {
  const response = await fetch(`http://127.0.0.1:${(server.address() as AddressInfo).port}${urlPath}`);
  return { status: response.status, text: await response.text() };
}

beforeEach(async () => {
  tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "unosim-serve-static-"));
  // A dot folder above the build directory, like a checkout below .claude/worktrees.
  const distPath = path.join(tempRoot, ".worktree", "dist", "public");
  fs.mkdirSync(path.join(distPath, "assets"), { recursive: true });
  fs.writeFileSync(path.join(distPath, "index.html"), "<!doctype html><title>UnoSim</title>");
  fs.writeFileSync(path.join(distPath, "assets", "app.js"), "console.log(1);");
  const app = express();
  serveStatic(app, distPath);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server.once("listening", resolve));
});

afterEach(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  fs.rmSync(tempRoot, { recursive: true, force: true });
});

describe("serveStatic", () => {
  it("serves built files", async () => {
    expect(await get("/assets/app.js")).toEqual({ status: 200, text: "console.log(1);" });
  });

  it("answers client routes with index.html below a dot folder", async () => {
    expect(await get("/some/client/route")).toEqual({ status: 200, text: "<!doctype html><title>UnoSim</title>" });
  });

  it("refuses a missing build directory", () => {
    expect(() => serveStatic(express(), path.join(tempRoot, "missing"))).toThrow(/Could not find the build directory/);
  });
});
