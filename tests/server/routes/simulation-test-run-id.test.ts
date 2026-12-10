import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { Logger } from "@shared/logger";
import { WSMessageType } from "@shared/schema";
import { registerSimulationWebSocket } from "../../../server/routes/simulation.ws";
import type { SandboxRunner } from "../../../server/services/sandbox-runner";

const SECRET = "a-secure-gateway-secret-with-32-characters";
const ORIGIN = "https://classroom.example";
const servers: Server[] = [];
const clients: WebSocket[] = [];

async function connect(acceptTestRunIds: boolean, testRunId: string) {
  const logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() };
  const server = createServer();
  registerSimulationWebSocket(server, {
    SandboxRunner: class {} as typeof SandboxRunner,
    getSimulationRateLimiter: () => ({ checkLimit: () => ({ allowed: true }) }),
    shouldSendSimulationEndMessage: () => true,
    getLastCompiledCode: () => null,
    logger: logger as unknown as Logger,
    trust: { mode: "gateway", gatewaySecret: SECRET, trustedProxy: "127.0.0.1" },
    allowedWebSocketOrigins: [ORIGIN],
    disableRateLimit: true,
    acceptTestRunIds,
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  const socket = new WebSocket(`ws://127.0.0.1:${port}/ws?testRunId=${encodeURIComponent(testRunId)}`, {
    headers: { Origin: ORIGIN, "X-UnoSim-Gateway-Secret": SECRET, "X-UnoSim-Subject": "learner", "X-UnoSim-Roles": "user" },
  });
  clients.push(socket);
  const types: string[] = [];
  socket.on("message", (data) => types.push(JSON.parse(String(data)).type));
  await new Promise<void>((resolve, reject) => {
    socket.once("open", resolve);
    socket.once("error", reject);
  });
  // The status message is sent right after registration; the handshake would follow it.
  await new Promise<void>((resolve) => setTimeout(resolve, 100));
  return { logger, types };
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("WebSocket test run ID", () => {
  it("is answered with a handshake in test mode", async () => {
    const { types } = await connect(true, "run_1");
    expect(types).toContain(WSMessageType.HANDSHAKE);
  });

  it("is ignored outside test mode", async () => {
    const { types, logger } = await connect(false, "run_1");
    expect(types).not.toContain(WSMessageType.HANDSHAKE);
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain("run_1");
  });

  it("is ignored when it is not URL-safe, even in test mode", async () => {
    const { types, logger } = await connect(true, "bad id\nforged");
    expect(types).not.toContain(WSMessageType.HANDSHAKE);
    expect(JSON.stringify(logger.debug.mock.calls)).not.toContain("forged");
  });

  it("logs connections at debug level", async () => {
    const { logger } = await connect(true, "run_1");
    expect(logger.debug).toHaveBeenCalledWith(expect.stringContaining("New WebSocket client connected"));
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
