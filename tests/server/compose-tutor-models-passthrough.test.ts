import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const repoRoot = join(__dirname, "../..");
const composeAvailable = spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status === 0;

/** `UNOSIM_TUTOR_AUTO_MODELS` as the backend container gets it; `null` or absent means unset. */
function containerValue(overrides: Record<string, string>): string | null | undefined {
  const result = spawnSync("docker", ["compose", "-f", join(repoRoot, "docker-compose.yml"), "--env-file", "/dev/null", "config", "--format", "json"], {
    encoding: "utf8",
    cwd: repoRoot,
    env: {
      PATH: process.env.PATH ?? "",
      HOME: process.env.HOME ?? "",
      PWD: repoRoot,
      DOCKER_GID: "999",
      UNOSIM_GATEWAY_SECRET: "g".repeat(32),
      UNOSIM_TRUSTED_PROXY: "127.0.0.1",
      UNOSIM_ALLOWED_WS_ORIGINS: "https://classroom.example.edu",
      ...overrides,
    },
  });
  expect(result.status, result.stderr).toBe(0);
  const parsed = JSON.parse(result.stdout) as { services: Record<string, { environment: Record<string, string | null> }> };
  return parsed.services["unosim-backend"].environment.UNOSIM_TUTOR_AUTO_MODELS;
}

describe.skipIf(!composeAvailable)("docker-compose pass-through of UNOSIM_TUTOR_AUTO_MODELS", () => {
  // A value set by Compose counts as an operator pin and hides tutor/models.yaml (LearningQuestions 7.3).
  it("stays unset in the container when the operator sets nothing", () => {
    expect(containerValue({}) ?? null).toBeNull();
  });

  it("keeps an empty value, which turns Automatic off", () => {
    expect(containerValue({ UNOSIM_TUTOR_AUTO_MODELS: "" })).toBe("");
  });

  it("passes a pinned list on unchanged", () => {
    expect(containerValue({ UNOSIM_TUTOR_AUTO_MODELS: "model-a,model-b" })).toBe("model-a,model-b");
  });
});
