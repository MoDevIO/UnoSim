import express from "express";
import type { Server } from "node:http";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@shared/logger", () => ({
  Logger: class {
    info() {}
    debug() {}
    warn() {}
    error() {}
  },
}));
vi.mock("../../../server/config", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../../server/config")>();
  return {
    ...original,
    config: { ...original.config, trust: { mode: "gateway", gatewaySecret: "a-secure-gateway-secret-with-32-characters", trustedProxy: "127.0.0.1" } },
  };
});
vi.mock("../../../server/services/sandbox-runner-pool", () => ({
  getSandboxRunnerPool: () => ({ shutdown: vi.fn().mockResolvedValue(undefined) }),
  initializeSandboxRunnerPool: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../../../server/services/compiler-with-fallback", () => ({ getCompilerWithFallback: () => ({}) }));
vi.mock("../../../server/routes/compiler.routes", () => ({ registerCompilerRoutes: vi.fn() }));
vi.mock("../../../server/routes/status.routes", () => ({ registerStatusRoutes: vi.fn() }));
vi.mock("../../../server/routes/config.routes", () => ({ registerConfigRoutes: vi.fn() }));
vi.mock("../../../server/routes/test-reset.routes", () => ({ registerTestResetRoute: vi.fn() }));
vi.mock("../../../server/routes/simulation.ws", () => ({
  registerSimulationWebSocket: () => ({
    wss: { close: (callback?: () => void) => callback?.() },
    stopAllRunnersAndNotify: vi.fn().mockResolvedValue({ cleanedUpCount: 0, cleanedTestRunIds: [] }),
  }),
}));

let server: Server | undefined;
afterEach(async () => {
  server?.closeAllConnections();
  await new Promise<void>((resolve) => (server ? server.close(() => resolve()) : resolve()));
  server = undefined;
});

it("refuses POST /api/uml/activity without a user, as it does for the Tutor and compile routes", async () => {
  const app = express();
  app.use(express.json());
  const { registerRoutes } = await import("../../../server/routes");
  await registerRoutes(app);
  server = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => server!.once("listening", resolve));
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const post = (path: string) => fetch(`${base}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: "void setup() {}" }) });
  const tutor = await post("/api/tutor/start-aspects");
  const uml = await post("/api/uml/activity");
  expect([401, 403]).toContain(tutor.status);
  expect(uml.status).toBe(tutor.status);
});
