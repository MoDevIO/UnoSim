import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const clientDir = join(process.cwd(), "client");
const html = readFileSync(join(clientDir, "index.html"), "utf8");

describe("client/index.html", () => {
  it("has a non-empty page title (WCAG 2.4.2)", () => {
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1].trim();
    expect(title).toBeTruthy();
  });

  it("does not block zooming (WCAG 1.4.4)", () => {
    expect(html).not.toMatch(/maximum-scale/);
    expect(html).not.toMatch(/user-scalable\s*=\s*no/);
  });

  it("links an icon file that exists and is not empty", () => {
    const href = /<link rel="icon"[^>]*href="\/([^"]+)"/.exec(html)?.[1];
    expect(href).toBeTruthy();
    expect(statSync(join(clientDir, "public", href as string)).size).toBeGreaterThan(0);
  });
});
