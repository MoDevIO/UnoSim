import { createHash } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { CourseContentLoader } from "../../../../server/services/course-content/course-content-loader";

const revision = "b".repeat(40);
const root = `/owner/repo/${revision}`;
const digest = (value: string) => createHash("sha256").update(value, "utf8").digest("hex");
const example = {
  id: "blink",
  title: "Blink",
  category: "Basics",
  main: "main.ino",
  files: [{ name: "main.ino", path: "examples/main.ino" }],
};
const MODELS = [
  "schemaVersion: 1",
  "models:",
  "  - model: openai-gpt-5.6-luna",
  "    tier: approved",
  "    temperature: 1",
  "    check:",
  "      date: 2026-12-20",
  "      reference: TUT-07 run of 2026-12-20",
  "  - model: openai-gpt-5.6-*",
  "    tier: fallback",
  "",
].join("\n");

function load(options: { models?: string; modelsDigest?: string; topics?: string }) {
  const manifest = [
    "schemaVersion: 1",
    options.topics ?? "topics: []",
    "strategies: []",
    ...(options.models === undefined ? [] : [
      "models:",
      "  path: tutor/models.yaml",
      `  sha256: "${options.modelsDigest ?? digest(options.models)}"`,
    ]),
    "",
  ].join("\n");
  const files: Record<string, string> = {
    [`${root}/manifest.json`]: JSON.stringify({ schemaVersion: 2, examples: [example], tutor: { manifest: "tutor/manifest.yaml" } }),
    [`${root}/examples/main.ino`]: "void setup() {}\n",
    [`${root}/tutor/manifest.yaml`]: manifest,
    ...(options.models === undefined ? {} : { [`${root}/tutor/models.yaml`]: options.models }),
  };
  const fetchText = vi.fn(async (url: URL) => {
    const body = files[url.pathname];
    if (body === undefined) throw new Error(`missing ${url.pathname}`);
    return body;
  });
  return new CourseContentLoader({ fetchText }, 2).load("owner/repo", revision);
}

describe("tutor/models.yaml in Course Content (ADR 0012)", () => {
  it("loads the curated model list next to the Tutor content", async () => {
    const loaded = await load({ models: MODELS });
    expect(loaded.tutor.status).toBe("valid");
    expect(loaded.tutorModels).toEqual({
      status: "valid",
      entries: [
        { model: "openai-gpt-5.6-luna", tier: "approved", temperature: 1 },
        { model: "openai-gpt-5.6-*", tier: "fallback" },
      ],
    });
  });

  it("reports no model list when the manifest names none", async () => {
    const loaded = await load({});
    expect(loaded.tutor.status).toBe("valid");
    expect(loaded.tutorModels).toEqual({ status: "absent" });
  });

  it.each([
    ["a hash mismatch", { models: MODELS, modelsDigest: "0".repeat(64) }],
    ["an approval without a check", { models: "schemaVersion: 1\nmodels:\n  - model: qwen3-8-27b\n    tier: approved\n" }],
    ["a YAML tag", { models: "schemaVersion: 1\nmodels: !!seq []\n" }],
  ])("keeps the Tutor content valid when the model list has %s", async (_label, options) => {
    const loaded = await load(options);
    expect(loaded.tutor.status).toBe("valid");
    expect(loaded.tutorModels.status).toBe("invalid");
  });

  it("keeps a valid model list when other Tutor content is broken", async () => {
    const loaded = await load({
      models: MODELS,
      topics: ["topics:", "  - id: arrays", "    path: tutor/topics/arrays.yaml", `    sha256: "${"0".repeat(64)}"`].join("\n"),
    });
    expect(loaded.tutor.status).toBe("invalid");
    expect(loaded.tutorModels.status).toBe("valid");
  });

  it("counts the model list into the content size", async () => {
    const withModels = await load({ models: MODELS });
    const without = await load({});
    expect(withModels.contentBytes).toBeGreaterThan(without.contentBytes);
  });
});
