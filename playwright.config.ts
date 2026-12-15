import { defineConfig, devices } from "@playwright/test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// All workers share the single webServer, on port 3000 unless E2E_PORT names another one (for
// example when port 3000 is taken by a server that is not ours).
// The previous per-worker port logic (basePort += PW_WORKER_INDEX) caused Worker 1
// to connect to the standalone Vite dev server on port 3001, which has its own HMR
// WebSocket.  HMR full-reloads triggered by that separate Vite instance were
// disconnecting the simulation WebSocket mid-test → killing Docker → no serial output.
const basePort = Number(process.env.E2E_PORT ?? 3000);
if (!Number.isInteger(basePort) || basePort < 1 || basePort > 65535) throw new Error("E2E_PORT must be a port number");
// The server allows embedding and WebSocket connections only from listed origins; on another port the
// test server lists exactly that port's two loopback origins, the same rule the defaults apply to 3000.
const testOrigins = [`http://localhost:${basePort}`, `http://127.0.0.1:${basePort}`];
const originEnvironment = basePort === 3000
  ? ""
  : `SIMULATOR_ALLOWED_PARENT_ORIGINS="'self',${testOrigins.join(",")}" UNOSIM_ALLOWED_WS_ORIGINS="${testOrigins.join(",")}" `;

export default defineConfig({
  testDir: "./e2e",
  // In CI, Arduino CLI compilation (cold start) can take 60-90 s, so we need
  // a larger per-test budget.  Locally 90 s is still the default.
  timeout: process.env.CI ? 180000 : 90000,

  // Global teardown: prints race-condition summary and runs leak check in CI
  globalTeardown: path.resolve(__dirname, "e2e/global-teardown.ts"),

  // Reporters: built-in list reporter + custom race-condition reporter
  reporter: [
    ["list"],
    [path.resolve(__dirname, "e2e/race-condition-reporter.ts")],
  ],

  // All scenarios share one backend. Only the tests tagged @server-runs run
  // sketches in the server's stateful sandbox pool (or load it with many
  // clients); they run one at a time in their own project. Every other test
  // uses the browser emulation and runs file by file in parallel workers.
  workers: 4,
  fullyParallel: false,
  projects: [
    { name: "browser", grepInvert: /@server-runs/ },
    { name: "server-runs", grep: /@server-runs/, workers: 1 },
    // Cross-browser smoke: the basic flow only, in the other two engines. A browser that cannot start
    // (Playwright's Firefox hangs on some macOS versions) must fail within a minute, not after the
    // default 180 s per test and retry.
    { name: "firefox-smoke", testMatch: /(smoke-and-flow|project-save-load)\.spec\.ts/, grepInvert: /@server-runs/, use: { ...devices["Desktop Firefox"], launchOptions: { timeout: 60_000 } } },
    { name: "webkit-smoke", testMatch: /(smoke-and-flow|project-save-load)\.spec\.ts/, grepInvert: /@server-runs/, use: { ...devices["Desktop Safari"], launchOptions: { timeout: 60_000 } } },
  ],
  // The default template adds the project name; the baselines predate the projects.
  snapshotPathTemplate: "{testDir}/{testFilePath}-snapshots/{arg}{-snapshotSuffix}{ext}",
  // One retry only so that the report tells a flaky test from a failing one. CI fails on every test that needed
  // the retry: a flake is fixed at its cause, not hidden by the retry.
  retries: 1,
  failOnFlakyTests: !!process.env.CI,

  expect: {
    timeout: 10000,         
  },
  use: {
    // Nutzt den dynamischen basePort für die Kommunikation mit dem Webserver
    baseURL: process.env.BASE_URL || `http://localhost:${basePort}`,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
    video: "off",
  },
  // ... restliche Config
  webServer: {
    // NODE_ENV=test serves dist/public. Build before starting the owned server so local runs cannot test a
    // stale client or stale board SVGs from an earlier checkout; scripts/e2e-build-current.mjs skips the
    // build (about half a minute) when dist/ is newer than every source, or when E2E_SKIP_BUILD=1 is set.
    // CI always builds.
    // Use the test-mode Express server with built assets (npm run dev:e2e).
    // dev:full also starts a separate Vite server on port 3001; this run owns
    // just the application server on port 3000.
    command: `npm run provision:libraries && { node scripts/e2e-build-current.mjs || NODE_ENV=production npm run build; } && ${originEnvironment}PORT=${basePort} SIMULATION_MAX_CONCURRENT=5 SANDBOX_START_MAX_CONCURRENT=8 VITE_DISABLE_TOASTS=true VITE_DISABLE_HMR=true npm run dev:e2e`,
    url: `http://localhost:${basePort}`,
    reuseExistingServer: false,
    timeout: 180 * 1000, 
    stdout: "pipe",
    stderr: "pipe",
  },
});
