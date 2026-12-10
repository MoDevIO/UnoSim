import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import type { Logger } from "@shared/logger";
import { registerSimulationWebSocket } from "../../../server/routes/simulation.ws";
import type { SandboxRunner } from "../../../server/services/sandbox-runner";
import { WebSocketConnectionLimiter } from "../../../server/security/websocket-connection-limiter";

const SECRET = "a-secure-gateway-secret-with-32-characters";
const ORIGIN = "https://classroom.example";
const servers: Server[] = [];
const clients: WebSocket[] = [];

async function harness(limits: { perSubject: number; total: number; ratePerMinute: number }) {
  const server = createServer();
  registerSimulationWebSocket(server, {
    SandboxRunner: class {} as typeof SandboxRunner,
    getSimulationRateLimiter: () => ({ checkLimit: () => ({ allowed: true }) }),
    shouldSendSimulationEndMessage: () => true,
    getLastCompiledCode: () => null,
    logger: { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn() } as unknown as Logger,
    trust: { mode: "gateway", gatewaySecret: SECRET, trustedProxy: "127.0.0.1" },
    allowedWebSocketOrigins: [ORIGIN],
    disableRateLimit: true,
    connectionLimits: limits,
  });
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as AddressInfo;
  /** Resolves with the open socket, or with the HTTP status of a refused upgrade. */
  const connect = (subject: string) => new Promise<WebSocket | number>((resolve, reject) => {
    const socket = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { Origin: ORIGIN, "X-UnoSim-Gateway-Secret": SECRET, "X-UnoSim-Subject": subject, "X-UnoSim-Roles": "user" },
    });
    clients.push(socket);
    socket.once("open", () => resolve(socket));
    socket.once("unexpected-response", (_req, response) => resolve(response.statusCode ?? 0));
    socket.once("error", (error) => { if (!String(error).includes("Unexpected server response")) reject(error); });
  });
  return { connect };
}

afterEach(async () => {
  for (const client of clients.splice(0)) client.terminate();
  await Promise.all(servers.splice(0).map((server) => new Promise<void>((resolve) => server.close(() => resolve()))));
});

describe("WebSocket connection limits", () => {
  it("refuses connection N+1 of a subject with 429, lets another subject in, and frees the slot on close", async () => {
    const { connect } = await harness({ perSubject: 2, total: 100, ratePerMinute: 100 });
    const first = await connect("learner-a") as WebSocket;
    await connect("learner-a");

    expect(await connect("learner-a")).toBe(429);
    expect(await connect("learner-b")).toBeInstanceOf(WebSocket);

    const closed = new Promise<void>((resolve) => first.once("close", () => resolve()));
    first.close();
    await closed;
    await new Promise<void>((resolve) => setTimeout(resolve, 50));
    expect(await connect("learner-a")).toBeInstanceOf(WebSocket);
  });

  it("refuses a connection over the server-wide limit", async () => {
    const { connect } = await harness({ perSubject: 10, total: 2, ratePerMinute: 100 });
    await connect("a");
    await connect("b");

    expect(await connect("c")).toBe(429);
  });
});

describe("WebSocketConnectionLimiter", () => {
  it("limits the connection rate of a subject per minute and recovers afterwards", () => {
    let now = 0;
    const limiter = new WebSocketConnectionLimiter({ perSubject: 100, total: 100, ratePerMinute: 3 }, () => now);

    expect([1, 2, 3].map(() => limiter.check("a"))).toEqual([undefined, undefined, undefined]);
    expect(limiter.check("a")).toBe("rate-limit");
    expect(limiter.check("b")).toBeUndefined();

    now = 61_000;
    expect(limiter.check("a")).toBeUndefined();
  });

  it("reports which limit was hit", () => {
    const limiter = new WebSocketConnectionLimiter({ perSubject: 1, total: 2, ratePerMinute: 100 });
    limiter.opened("a");

    expect(limiter.check("a")).toBe("subject-limit");
    limiter.opened("b");
    expect(limiter.check("c")).toBe("total-limit");
    limiter.closed("b");
    expect(limiter.check("c")).toBeUndefined();
  });
});
