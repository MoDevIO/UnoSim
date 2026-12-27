import { defineConfig } from "vitest/config";
import path from "node:path";

// Force NODE_ENV to 'test' regardless of shell environment.
// Vitest uses `process.env.NODE_ENV ??= "test"` which cannot override a
// pre-existing shell value (e.g. NODE_ENV=production from .env Scenario 2).
// React reads process.env.NODE_ENV at require() time; production builds lack
// act() support, which breaks all client-side tests.
process.env.NODE_ENV = "test";

const __dirname = path.resolve();

// Worker threads start faster than forked processes; for the unit projects this saves about 10% of
// the run. Not the vm pools (they leak module mocks between test files), and not the integration
// projects, which spawn processes and handle signals.
const unitPool = "threads" as const;

// These tests open real local HTTP listeners; parallel file execution has
// caused sporadic ECONNRESET and 30-second HTTP timeouts despite stable
// isolated runs, so keep only this group serial.
/** Needs arduino-cli and the provisioned libraries (npm run test:integration). */
const integrationToolchainTests = [
  "tests/integration/avr-emulator-board-pinmap.test.ts",
  "tests/integration/runtime-corpus-fixtures.test.ts",
  "tests/integration/compile-artifact.test.ts",
  "tests/integration/library-aunit.test.ts",
  "tests/integration/library-catalog-packages.test.ts",
  "tests/integration/builtin-examples.test.ts",
  "tests/integration/format-code-compiler.test.ts",
  "tests/integration/toolchain-cores.test.ts",
  "tests/integration/compiler-canaries.test.ts",
  "tests/integration/compile-include-boundary.test.ts",
  "tests/integration/sketch-runtime-fidelity.test.ts",
  "tests/server/telemetry-heartbeat-integration.test.ts",
  "tests/core/sandbox-stress.test.ts",
] as const;

/** Needs Docker and the sandbox images (npm run test:docker). */
const integrationDockerTests = [
  "tests/integration/serial-flooding.test.ts",
  "tests/integration/serial-flow.test.ts",
  "tests/server/pause-resume-digitalread.test.ts",
  "tests/server/pause-resume-timing.test.ts",
  "tests/server/timing-delay.test.ts",
  "tests/server/services/sandbox-lifecycle.integration.test.ts",
  "tests/server/services/serial-backpressure.test.ts",
  "tests/integration/docker-security-contract.test.ts",
  "tests/integration/compile-sandbox-contract.test.ts",
  "tests/integration/compile-sandbox-libraries.test.ts",
  "tests/integration/sandbox-orphan-sweep.test.ts",
  "tests/integration/runtime-output-storm.test.ts",
  "tests/integration/paused-run-budget.test.ts",
  "tests/integration/docker-build-context-permissions.test.ts",
] as const;

/**
 * Each diagram starts a JVM with the real PlantUML. These files took almost 40% of the work of the fast Tutor
 * quality gate, so only that gate leaves them out; `unit-node` runs them in the unit shards and the coverage pass.
 */
const tutorUmlRendererTests = [
  "tests/server/services/tutor/uml/code-activity-render.test.ts",
  "tests/server/services/tutor/uml/export-contract.test.ts",
  "tests/server/services/tutor/uml/renderer.test.ts",
  "tests/server/services/tutor/uml/review-round1.test.ts",
] as const;

/** Load and capacity measurements; no automatic gate. */
const loadTests = [
  "tests/server/load-suite.test.ts",
  "tests/server/load-*-client*.test.ts",
  "tests/server/services/scalability-stress.test.ts",
  "tests/integration/concurrent-50-clients.test.ts",
] as const;

const serializedHttpUnitTests = [
  "tests/server/cache-optimization.test.ts",
  "tests/server/cli-label-isolation.test.ts",
  "tests/server/dev-entrypoint.test.ts",
  "tests/server/routes/compiler.routes.test.ts",
  "tests/server/routes/compiler-binary-payload.test.ts",
  "tests/server/routes/compiler-board.routes.test.ts",
  "tests/server/routes/simulation-runtime-unavailable.test.ts",
  "tests/server/routes/runtime-readiness.test.ts",
  "tests/server/routes/compiler-artifact.routes.test.ts",
  "tests/server/routes/api-rate-limit-key.test.ts",
  "tests/server/security/content-security-policy.test.ts",
  "tests/server/routes/simulation-connection-lifecycle.test.ts",
  "tests/server/routes/simulation-connection-limits.test.ts",
  "tests/server/routes/simulation-test-run-id.test.ts",
  "tests/server/routes/compiler-capacity.test.ts",
  "tests/server/routes/status-compile-capacity.test.ts",
  "tests/server/routes/api-not-found.test.ts",
  "tests/server/routes/simulation-source-logging.test.ts",
  "tests/server/routes/examples.routes.test.ts",
  "tests/server/routes/routes-core.test.ts",
  "tests/server/routes/server-status-observability.test.ts",
  "tests/server/routes/server-status.test.ts",
  "tests/server/routes/simulation-admission.test.ts",
  "tests/server/routes/simulation-last-compiled-code.test.ts",
  "tests/server/routes/sketches.routes.test.ts",
  "tests/server/routes/simulation-start-readiness.test.ts",
  "tests/server/routes/shutdown-websocket.test.ts",
  "tests/server/routes/test-reset.routes.test.ts",
  "tests/server/routes/tutor.routes.test.ts",
  "tests/server/routes/tutor-diagnostics.routes.test.ts",
  "tests/server/routes/tutor-review.routes.test.ts",
  "tests/server/routes/tutor-board.routes.test.ts",
  "tests/server/routes/tutor-mocked-dialog.routes.test.ts",
  "tests/server/routes/websocket-lifecycle-handlers.test.ts",
  "tests/server/security/access-control.test.ts",
  "tests/server/services/protocol-version.test.ts",
  "tests/integration/simulation-state-sequence.test.ts",
] as const;

export default defineConfig({
  resolve: {
    alias: {
      "@shared": path.resolve(__dirname, "shared"),
      "@": path.resolve(__dirname, "client", "src"),
    },
  },
  test: {
    globals: true,
    environmentOptions: {
      jsdom: {
        // Use in-memory storage instead of file-based to avoid --localstorage-file warning
        // This ensures localStorage is not persisted to disk during tests
        url: "http://localhost",
        storageQuota: 10000000, // 10MB quota
        pretendToBeVisual: true,
      },
    },
    exclude: [
      "**/node_modules/**",
      "**/dist/**",
      "**/cypress/**",
      "**/.{git,cache,output,temp}/**",
      "**/{karma,rollup,webpack,vite,vitest,jest,ava,babel,nyc}.config.*",
      "e2e/**",
    ],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "json-summary", "html", "lcov"],
      reportsDirectory: "coverage",
      exclude: ["tests/**", "packages/*/tests/**", "e2e/**", "**/node_modules/**", "**/dist/**"],
    },
    // Policy-Konformität: Flush-on-Failure Mechanismus
    // Bei Test-Fehlschlag wird Debug-Buffer auf Konsole geflushert
    silent: false,
    testTimeout: 30000,
    hookTimeout: 10000,
    projects: [
      {
        extends: true,
        test: {
          name: "unit-client",
          pool: unitPool,
          include: ["tests/client/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          setupFiles: ["./tests/setup.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "unit-node",
          pool: unitPool,
          include: [
            "tests/server/**/*.test.ts",
            "tests/shared/**/*.test.ts",
            "tests/core/**/*.test.ts",
            "tests/utils/**/*.test.ts",
            "tests/integration/**/*.test.ts",
          ],
          exclude: [
            "tests/integration/worker-pool.*.test.ts",
            ...integrationToolchainTests,
            ...integrationDockerTests,
            ...loadTests,
            ...serializedHttpUnitTests,
          ],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts", "./tests/setup.isolated-cache.ts"],
        },
      },
      {
        extends: true,
        test: {
          // The fast Tutor gate (npm run test:tutor-quality): a subset of `unit-node`, not part of the unit runs.
          name: "tutor-quality",
          pool: unitPool,
          include: ["tests/server/services/tutor/**/*.test.ts", "tests/server/services/course-content/**/*.test.ts"],
          exclude: [...tutorUmlRendererTests],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts", "./tests/setup.isolated-cache.ts"],
        },
      },
      {
        extends: true,
        test: {
          // The emulation core is independent of UnoSim: no UnoSim setup files.
          name: "unit-emulator",
          pool: unitPool,
          include: ["packages/avr-emulator/tests/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        extends: true,
        test: {
          name: "unit-node-http",
          pool: unitPool,
          include: [...serializedHttpUnitTests],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts", "./tests/setup.isolated-cache.ts"],
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
      {
        extends: true,
        test: {
          name: "integration-toolchain",
          include: [...integrationToolchainTests],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts"],
          // The shared library directory is provisioned once, before any file runs.
          globalSetup: ["./tests/global-setup.toolchain.ts"],
          // Two files at a time: the runtime corpus runs next to the remaining files.
          maxWorkers: 2,
          // Concurrent tests within a file: each runs one arduino-cli process at a time.
          maxConcurrency: 6,
          // A real compile takes 20-25 s on a CI runner; with six of them sharing the CPU the shared 30 s limit
          // is reached by load alone (library-catalog-packages on main). The limit covers waiting for the CPU.
          testTimeout: 120_000,
          // Up to 12 compiles are in flight (2 files x 6 tests), but the compile gate lets only CPUs - 1 through
          // (3 on a 4-core runner), and a request waits at most 30 s for a slot. The rest of the 12 waited behind
          // real compiles and failed with "Compile slot timeout after 30000ms" on a slow runner (PR #520, #533).
          // One slot per test in flight leaves no queue; the CPU is shared and the test timeout above covers that.
          env: { COMPILE_MAX_CONCURRENT: "12" },
        },
      },
      {
        extends: true,
        test: {
          name: "integration-docker",
          include: [...integrationDockerTests],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts"],
          globalSetup: ["./tests/global-setup.docker.ts"],
          // Two files at a time, each in its own worker; tests within a file stay serial (shared runner and
          // hooks). Containers carry this run's owner label and UUID names, sketches UUID directories.
          fileParallelism: true,
          maxWorkers: 2,
        },
      },
      {
        extends: true,
        test: {
          name: "load",
          include: [...loadTests],
          environment: "node",
          setupFiles: ["./tests/setup.node.ts"],
          fileParallelism: false,
          maxWorkers: 1,
        },
      },
    ],
  },
});
