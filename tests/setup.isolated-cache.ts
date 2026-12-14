import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll } from "vitest";

// The compiler keeps its HEX and instant caches below BUILD_CACHE_DIR (default: storage/cache of the checkout).
// A unit test that compiles with a mocked CLI must not read what an earlier run, an E2E run or a real compile
// left there (a cached success answers a test that expects the mocked failure), and must not fill the
// checkout's cache either. Each test file gets an empty directory of its own, removed afterwards. A test that
// needs another directory sets BUILD_CACHE_DIR itself before it imports the configuration.
const cacheDir = mkdtempSync(join(tmpdir(), "unosim-test-build-cache-"));
process.env.BUILD_CACHE_DIR = cacheDir;

afterAll(() => {
  rmSync(cacheDir, { recursive: true, force: true });
});
