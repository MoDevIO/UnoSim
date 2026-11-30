import { mkdtemp, readFile, rm, access } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { test } from "node:test";
import { installVerifiedArtifact } from "../../scripts/provision-tutor-uml.mjs";
const hash = (value) => createHash("sha256").update(value).digest("hex");

test("rejects a corrupt download without publishing a finished artifact", async () => {
 const dir = await mkdtemp(path.join(tmpdir(), "uml-runtime-"));
 const destination = path.join(dir, "renderer.jar");
 try {
  await assert.rejects(installVerifiedArtifact({ url: "https://example.invalid/renderer.jar", sha256: hash("expected"), destination }, async () => new Response("corrupt")), /checksum/i);
  await assert.rejects(access(destination));
 } finally { await rm(dir, { recursive: true, force: true }); }
});

test("verifies cached content and reuses it without another download", async () => {
 const dir = await mkdtemp(path.join(tmpdir(), "uml-runtime-"));
 const destination = path.join(dir, "renderer.jar");
 let downloads = 0;
 const fetcher = async () => { downloads++; return new Response("expected"); };
 const spec = { url: "https://example.invalid/renderer.jar", sha256: hash("expected"), destination };
 try {
  await installVerifiedArtifact(spec, fetcher);
  await installVerifiedArtifact(spec, fetcher);
  assert.equal(downloads, 1);
  assert.equal(await readFile(destination, "utf8"), "expected");
 } finally { await rm(dir, { recursive: true, force: true }); }
});

const noWait = { delayMs: 2_000, sleep: async () => {} };

async function withDestination(run) {
 const dir = await mkdtemp(path.join(tmpdir(), "uml-runtime-"));
 try { await run(path.join(dir, "renderer.jar")); } finally { await rm(dir, { recursive: true, force: true }); }
}

test("tries again after network errors and transient statuses, waiting longer each time", async () => {
 await withDestination(async (destination) => {
  const answers = [() => { throw new TypeError("fetch failed"); }, () => ({ ok: false, status: 618 }), () => new Response("", { status: 503 }), () => new Response("expected")];
  const waits = [];
  let calls = 0;
  await installVerifiedArtifact({ url: "https://example.invalid/renderer.jar", sha256: hash("expected"), destination }, async () => answers[calls++](), { ...noWait, sleep: async (ms) => { waits.push(ms); } });
  assert.equal(calls, 4);
  assert.deepEqual(waits, [2_000, 4_000, 8_000]);
  assert.equal(await readFile(destination, "utf8"), "expected");
 });
});

test("gives up after the last attempt with the last error", async () => {
 await withDestination(async (destination) => {
  let calls = 0;
  const fetcher = async () => { calls++; return new Response("", { status: 502 }); };
  await assert.rejects(installVerifiedArtifact({ url: "https://example.invalid/renderer.jar", sha256: hash("expected"), destination }, fetcher, { ...noWait, attempts: 3 }), /HTTP 502/);
  assert.equal(calls, 3);
  await assert.rejects(access(destination));
 });
});

test("does not try again for a missing artifact or a checksum mismatch", async () => {
 await withDestination(async (destination) => {
  for (const [answer, error] of [[() => new Response("", { status: 404 }), /HTTP 404/], [() => new Response("corrupt"), /checksum/i]]) {
   let calls = 0;
   await assert.rejects(installVerifiedArtifact({ url: "https://example.invalid/renderer.jar", sha256: hash("expected"), destination }, async () => { calls++; return answer(); }, noWait), error);
   assert.equal(calls, 1);
  }
 });
});
