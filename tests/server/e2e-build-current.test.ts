import { mkdir, mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildIsCurrent } from "../../scripts/e2e-build-current.mjs";

let root: string;
const at = (seconds: number) => new Date(1_800_000_000_000 + seconds * 1000);

async function write(path: string, seconds: number) {
  const full = join(root, path);
  await mkdir(join(full, ".."), { recursive: true });
  await writeFile(full, "x");
  await utimes(full, at(seconds), at(seconds));
}

async function projectWithBuild() {
  await write("client/src/main.tsx", 10);
  await write("server/index.ts", 10);
  await write("package.json", 10);
  await write("dist/index.js", 20);
  await write("dist/public/index.html", 30);
}

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "unosim-e2e-build-"));
});
afterEach(() => rm(root, { recursive: true, force: true }));

describe("buildIsCurrent", () => {
  it("is current when dist/ is newer than every source", async () => {
    await projectWithBuild();

    expect(await buildIsCurrent({ root, env: {} })).toMatchObject({ current: true });
  });

  it("is stale when a source changed after the build", async () => {
    await projectWithBuild();
    await write("shared/schema.ts", 25);

    expect(await buildIsCurrent({ root, env: {} })).toMatchObject({ current: false, reason: "a source is newer than dist/" });
  });

  it("compares with the oldest output, not the newest", async () => {
    await projectWithBuild();
    await write("client/src/new.tsx", 25); // after dist/index.js (20), before the HTML (30)

    expect((await buildIsCurrent({ root, env: {} })).current).toBe(false);
  });

  it("is stale when dist/ is missing or incomplete", async () => {
    await write("client/src/main.tsx", 10);
    expect(await buildIsCurrent({ root, env: {} })).toMatchObject({ current: false });

    await write("dist/index.js", 20);
    expect(await buildIsCurrent({ root, env: {} })).toMatchObject({ current: false, reason: "dist/ is missing or incomplete" });
  });

  it("lets E2E_SKIP_BUILD=1 skip a stale build, but not a missing one", async () => {
    await projectWithBuild();
    await write("shared/schema.ts", 40);
    expect(await buildIsCurrent({ root, env: { E2E_SKIP_BUILD: "1" } })).toMatchObject({ current: true });

    await rm(join(root, "dist"), { recursive: true });
    expect(await buildIsCurrent({ root, env: { E2E_SKIP_BUILD: "1" } })).toMatchObject({ current: false });
  });

  it("never skips in CI", async () => {
    await projectWithBuild();

    expect(await buildIsCurrent({ root, env: { CI: "true", E2E_SKIP_BUILD: "1" } })).toMatchObject({ current: false, reason: "CI always builds" });
  });
});
