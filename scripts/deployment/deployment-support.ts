import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { appendFile, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { connect } from "node:net";
import type { IncomingHttpHeaders } from "node:http";
import https from "node:https";
import WebSocket from "ws";

/** Shared process, HTTPS and WebSocket helpers of the deployment tests. */

export type CommandResult = { code: number; stdout: string; stderr: string };
export type HttpResult = { statusCode: number; headers: IncomingHttpHeaders; body: string };

export const blinkSketch = `void setup() { Serial.begin(9600); pinMode(13, OUTPUT); }
void loop() {
  digitalWrite(13, HIGH); Serial.println("LED ON"); delay(500);
  digitalWrite(13, LOW); Serial.println("LED OFF"); delay(500);
}`;

export const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function runCommand(
  command: string,
  args: string[],
  options: { cwd?: string; env?: NodeJS.ProcessEnv; timeoutMs?: number; input?: string } = {},
): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      env: options.env ?? process.env,
      stdio: [options.input === undefined ? "ignore" : "pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    let settled = false;
    const timeout = options.timeoutMs
      ? setTimeout(() => {
          child.kill("SIGTERM");
          setTimeout(() => child.kill("SIGKILL"), 2_000).unref();
        }, options.timeoutMs)
      : undefined;

    child.stdout?.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr?.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    if (options.input !== undefined) child.stdin?.end(options.input);
    child.once("error", (error) => {
      if (timeout) clearTimeout(timeout);
      if (!settled) {
        settled = true;
        reject(error);
      }
    });
    child.once("close", (code, signal) => {
      if (timeout) clearTimeout(timeout);
      if (settled) return;
      settled = true;
      resolve({
        code: code ?? (signal ? 1 : 0),
        stdout,
        stderr: signal ? `${stderr}\nprocess signal: ${signal}` : stderr,
      });
    });
  });
}

export async function checked(
  command: string,
  args: string[],
  options: Parameters<typeof runCommand>[2] = {},
): Promise<CommandResult> {
  const result = await runCommand(command, args, options);
  if (result.code !== 0) {
    throw new Error(`${command} ${args.join(" ")} failed (exit ${result.code})\n${result.stderr || result.stdout}`);
  }
  return result;
}

export async function findFreePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  assert(address && typeof address !== "string", "could not determine a free port");
  const port = address.port;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
}

/** Whether something accepts connections at `host:port`; a refused connection means the port is free. */
export function isPortAnswering(port: number, host = "127.0.0.1", timeoutMs = 1_000): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host });
    const done = (answering: boolean) => {
      socket.destroy();
      resolve(answering);
    };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/**
 * Fails fast when a fixed port the topology needs is already taken. A process that may not bind low ports cannot
 * try (EACCES), and a listener on a low port of another address would go unseen; so the port is also probed with a
 * connection, which needs no privilege.
 */
export async function assertPortFree(port: number, host = "127.0.0.1"): Promise<void> {
  const server = createServer();
  let bound = true;
  try {
    await new Promise<void>((resolve, reject) => {
      server.once("error", reject);
      server.listen(port, host, () => resolve());
    });
  } catch (error) {
    // Unprivileged runners may not bind low ports themselves; only a port that
    // is already in use is a definite conflict.
    if ((error as NodeJS.ErrnoException).code !== "EACCES") {
      throw new Error(`${host}:${port} is required by the deployment topology but unavailable: ${String(error)}`);
    }
    bound = false;
  }
  if (bound) await new Promise<void>((resolve) => server.close(() => resolve()));
  if (await isPortAnswering(port, host)) {
    throw new Error(`${host}:${port} is required by the deployment topology but something already listens there`);
  }
}

export async function httpsRequest(
  target: { port: number; ca: Buffer; host?: string },
  requestPath: string,
  options: { method?: string; headers?: Record<string, string>; body?: string; timeoutMs?: number } = {},
): Promise<HttpResult> {
  return new Promise((resolve, reject) => {
    const request = https.request(
      {
        hostname: target.host ?? "127.0.0.1",
        port: target.port,
        path: requestPath,
        method: options.method ?? "GET",
        ca: target.ca,
        rejectUnauthorized: true,
        headers: options.headers,
      },
      (response) => {
        let body = "";
        response.setEncoding("utf8");
        response.on("data", (chunk) => { body += chunk; });
        response.once("end", () => resolve({
          statusCode: response.statusCode ?? 0,
          headers: response.headers,
          body,
        }));
      },
    );
    request.setTimeout(options.timeoutMs ?? 20_000, () => request.destroy(new Error("HTTPS request timed out")));
    request.once("error", reject);
    if (options.body) request.write(options.body);
    request.end();
  });
}

function describeError(error: unknown): string {
  return error instanceof Error ? String(error) : JSON.stringify(error);
}

export async function waitFor(
  description: string,
  probe: () => Promise<boolean>,
  timeoutMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let lastError: unknown;
  while (Date.now() < deadline) {
    try {
      if (await probe()) return;
    } catch (error) {
      lastError = error;
    }
    await sleep(500);
  }
  const suffix = lastError ? `: ${describeError(lastError)}` : "";
  throw new Error(`Timed out waiting for ${description}${suffix}`);
}

type ComposeRunner = (args: string[], timeoutMs?: number) => Promise<CommandResult>;

/**
 * A timeline of one deployment run in a file: events written by the test and, every `intervalMs`, the listening
 * sockets on 443, 8443 and 3000 (with the process where sudo allows) and the Docker containers with their ports.
 * It answers who held a port and since when, which a snapshot taken after the failure cannot. CI uploads the file.
 */
export function startTrace(file: string, intervalMs = 1_000): { event: (text: string) => void; stop: () => Promise<void> } {
  let stopped = false;
  let pending: Promise<void> = Promise.resolve();
  const append = (text: string) => appendFile(file, `${new Date().toISOString()} ${text}\n`).catch(() => undefined);
  const sample = async () => {
    const sockets = await listeningGatewaySockets().catch((error) => `sockets unavailable: ${describeError(error)}`);
    const containers = await runCommand("docker", ["ps", "-a", "--format", "{{.Names}} {{.Status}} {{.Ports}}"], { timeoutMs: 10_000 })
      .then((result) => result.stdout.trim())
      .catch((error) => `docker ps unavailable: ${describeError(error)}`);
    await append(`SAMPLE\n${sockets}\n--\n${containers}`);
  };
  const loop = (async () => {
    while (!stopped) {
      pending = sample();
      await pending;
      await sleep(intervalMs);
    }
  })();
  return {
    event: (text) => { void append(`EVENT ${text}`); },
    stop: async () => {
      stopped = true;
      await loop;
    },
  };
}

/** The listening TCP sockets on the ports of the gateway topology, with their process where `ss` may show it. */
export async function listeningGatewaySockets(): Promise<string> {
  // Without root `ss` leaves the process column empty; a CI runner has passwordless sudo.
  let sockets = await runCommand("sudo", ["-n", "ss", "-ltnp"], { timeoutMs: 10_000 }).catch(() => undefined);
  if (sockets?.code !== 0) sockets = await runCommand("ss", ["-ltnp"], { timeoutMs: 10_000 });
  return sockets.stdout.split("\n").filter((line, index) => index === 0 || /:(443|8443|3000)\s/.test(line)).join("\n");
}

/**
 * Prints what a failed gateway wait needs: container states, the gateway's own log, the listening sockets on its
 * ports (with `before`, the same list taken before the stack started, to tell a holder that was there from one
 * that arrived), published Docker ports and the docker-proxy and nginx processes of the host.
 */
export async function printGatewayDiagnostics(label: string, compose: ComposeRunner, service: string, before?: string): Promise<void> {
  const section = async (title: string, collect: () => Promise<string>): Promise<void> => {
    try {
      console.error(`[${label}] ${title}:\n${await collect()}`);
    } catch (error) {
      console.error(`[${label}] ${title} unavailable: ${describeError(error)}`);
    }
  };
  await section("compose ps -a", async () => (await compose(["ps", "-a"], 30_000)).stdout);
  await section(`${service} log`, async () => {
    const logs = await compose(["logs", "--no-color", "--tail", "200", service], 30_000);
    return `${logs.stdout}${logs.stderr}`.trim() || "(empty)";
  });
  if (before !== undefined) await section("listening sockets on 443, 8443 and 3000 before the stack started", async () => before);
  await section("listening sockets on 443, 8443 and 3000", listeningGatewaySockets);
  await section("published Docker ports", async () => (await runCommand("docker", ["ps", "-a", "--format", "{{.Names}}\t{{.Status}}\t{{.Ports}}"], { timeoutMs: 20_000 })).stdout);
  await section("docker-proxy and nginx processes", async () => (await runCommand("ps", ["-eo", "pid,etimes,args"], { timeoutMs: 10_000 })).stdout.split("\n").filter((line, index) => index === 0 || /docker-proxy|nginx/.test(line)).join("\n"));
}

/**
 * Throws at once when the gateway container is not running: it was never created, or it exited (with its exit code
 * and log). Waiting on the readiness URL of a gateway that is gone only turns that into a timeout without a cause.
 */
export async function assertGatewayContainerRunning(compose: ComposeRunner, service: string): Promise<void> {
  const id = (await compose(["ps", "-a", "-q", service], 30_000)).stdout.trim();
  if (!id) throw new Error(`gateway container "${service}" was never created`);
  const state = (await checked("docker", ["inspect", "-f", "{{.State.Status}} {{.State.ExitCode}}", id], { timeoutMs: 20_000 })).stdout.trim();
  const [status, exitCode] = state.split(" ");
  if (status === "exited" || status === "dead") {
    const logs = await compose(["logs", "--no-color", "--tail", "100", service], 30_000);
    throw new Error(`gateway container "${service}" is ${status} (exit code ${exitCode}):\n${logs.stdout}${logs.stderr}`);
  }
}

/**
 * Waits until the gateway answers its readiness URL, as long as its container runs. A container that is gone
 * ends the wait at once with its exit code and log; `waitFor` itself would swallow that error as one more
 * failed probe.
 */
export async function waitForGatewayReadiness(
  compose: ComposeRunner,
  service: string,
  gateway: { port: number; ca: Buffer },
  description: string,
  timeoutMs: number,
): Promise<void> {
  let containerError: Error | undefined;
  await waitFor(description, async () => {
    try {
      await assertGatewayContainerRunning(compose, service);
    } catch (error) {
      containerError = error instanceof Error ? error : new Error(String(error));
      return true;
    }
    const response = await httpsRequest(gateway, "/api/readiness", { timeoutMs: 5_000 });
    return response.statusCode === 200;
  }, timeoutMs);
  if (containerError) throw containerError;
}

export function parseJson(body: string): Record<string, any> {
  return JSON.parse(body) as Record<string, any>;
}

export async function listContainerNames(): Promise<Set<string>> {
  const result = await checked("docker", ["ps", "-a", "--format", "{{.Names}}"]);
  return new Set(result.stdout.split("\n").map((line) => line.trim()).filter(Boolean));
}

export async function resolveDockerGid(): Promise<string> {
  if (process.env.DOCKER_GID) return process.env.DOCKER_GID;
  for (const args of [["-c", "%g", "/var/run/docker.sock"], ["-f", "%g", "/var/run/docker.sock"]]) {
    const result = await runCommand("stat", args);
    if (result.code === 0 && /^\d+$/.test(result.stdout.trim())) return result.stdout.trim();
  }
  return "0";
}

/**
 * Uses images built by CI when given, otherwise builds both from the working
 * tree. Returns whether the images belong to this run and must be removed.
 */
export async function prepareImages(runId: string): Promise<{ server: string; sandbox: string; compileSandbox: string; owned: boolean }> {
  const prebuiltServer = process.env.DEPLOYMENT_PREBUILT_SERVER_IMAGE;
  const prebuiltSandbox = process.env.DEPLOYMENT_PREBUILT_SANDBOX_IMAGE;
  const prebuiltCompileSandbox = process.env.DEPLOYMENT_PREBUILT_COMPILE_SANDBOX_IMAGE;
  if (prebuiltServer && prebuiltSandbox && prebuiltCompileSandbox) {
    for (const image of [prebuiltServer, prebuiltSandbox, prebuiltCompileSandbox]) {
      await checked("docker", ["image", "inspect", image], { timeoutMs: 20_000 });
    }
    return { server: prebuiltServer, sandbox: prebuiltSandbox, compileSandbox: prebuiltCompileSandbox, owned: false };
  }
  const server = `unosim-server:deployment-${runId}`;
  const sandbox = `unosim-sandbox:deployment-${runId}`;
  const compileSandbox = `unosim-compile-sandbox:deployment-${runId}`;
  console.log(`[deployment] building ${sandbox}`);
  await checked("docker", ["build", "-f", "Dockerfile.sandbox", "-t", sandbox, "."], { timeoutMs: 900_000 });
  console.log(`[deployment] building ${compileSandbox}`);
  await checked("docker", ["build", "-f", "Dockerfile.compile-sandbox", "-t", compileSandbox, "."], { timeoutMs: 900_000 });
  console.log(`[deployment] building ${server}`);
  await checked("docker", ["build", "-t", server, "."], { timeoutMs: 1_800_000 });
  return { server, sandbox, compileSandbox, owned: true };
}

/** A container the backend starts per run (`unosim-sandbox-*`) or per compile (`unosim-compile-*`, plan P2.4). */
export function isBackendSandboxContainer(name: string): boolean {
  return name.startsWith("unosim-sandbox-") || name.startsWith("unosim-compile-");
}

export async function createTestCertificate(directory: string, names: { certificate: string; key: string }): Promise<Buffer> {
  const certificate = `${directory}/${names.certificate}`;
  await checked("openssl", [
    "req", "-x509", "-newkey", "rsa:2048", "-nodes",
    "-keyout", `${directory}/${names.key}`, "-out", certificate,
    "-days", "1", "-subj", "/CN=localhost",
    "-addext", "subjectAltName=DNS:localhost,IP:127.0.0.1",
  ], { timeoutMs: 30_000 });
  return readFile(certificate);
}

export function openWebSocket(
  target: { port: number; ca: Buffer },
  origin: string,
  headers: Record<string, string> = {},
): Promise<WebSocket> {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(`wss://127.0.0.1:${target.port}/ws`, {
      ca: target.ca,
      rejectUnauthorized: true,
      headers: { Origin: origin, ...headers },
    });
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error("WebSocket open timed out"));
    }, 20_000);
    const onError = (error: Error) => {
      clearTimeout(timer);
      reject(error);
    };
    socket.once("open", () => {
      clearTimeout(timer);
      socket.removeListener("error", onError);
      resolve(socket);
    });
    socket.once("error", onError);
  });
}

/** `ws` delivers text frames as Buffer, ArrayBuffer or fragment list depending on its options. */
function rawDataToString(raw: WebSocket.RawData): string {
  if (Array.isArray(raw)) return Buffer.concat(raw).toString("utf8");
  if (Buffer.isBuffer(raw)) return raw.toString("utf8");
  return Buffer.from(raw).toString("utf8");
}

export function nextWebSocketMessage(
  socket: WebSocket,
  predicate: (message: Record<string, any>) => boolean,
  timeoutMs = 30_000,
): Promise<Record<string, any>> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.removeListener("message", onMessage);
      reject(new Error("timed out waiting for expected WebSocket message"));
    }, timeoutMs);
    const onMessage = (raw: WebSocket.RawData) => {
      try {
        const message = JSON.parse(rawDataToString(raw)) as Record<string, any>;
        if (!predicate(message)) return;
        clearTimeout(timer);
        socket.removeListener("message", onMessage);
        resolve(message);
      } catch (error) {
        clearTimeout(timer);
        socket.removeListener("message", onMessage);
        reject(error);
      }
    };
    socket.on("message", onMessage);
  });
}

export async function expectRejectedOrigin(target: { port: number; ca: Buffer }, origin = "https://invalid.example"): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const socket = new WebSocket(`wss://127.0.0.1:${target.port}/ws`, {
      ca: target.ca,
      rejectUnauthorized: true,
      headers: { Origin: origin },
    });
    const timer = setTimeout(() => {
      socket.terminate();
      reject(new Error(`WebSocket with origin ${origin} was not rejected`));
    }, 10_000);
    socket.once("unexpected-response", (_request, response) => {
      clearTimeout(timer);
      socket.terminate();
      if (response.statusCode !== 403) {
        reject(new Error(`WebSocket with origin ${origin} returned ${response.statusCode}, expected 403`));
        return;
      }
      resolve();
    });
    socket.once("open", () => {
      clearTimeout(timer);
      socket.terminate();
      reject(new Error(`WebSocket with origin ${origin} unexpectedly opened`));
    });
    socket.once("error", (error) => {
      // ws emits an error after some rejected handshakes; unexpected-response
      // remains the authoritative status check.
      if ((error as NodeJS.ErrnoException).code === "ECONNRESET") return;
    });
  });
}

/** Removes sandbox containers this run created; reports them as a failure. */
export async function removeLeakedSandboxes(baseline: Set<string>): Promise<string[]> {
  const after = await listContainerNames();
  const leaked = [...after].filter((name) => !baseline.has(name) && isBackendSandboxContainer(name));
  for (const name of leaked) await runCommand("docker", ["rm", "-f", name], { timeoutMs: 20_000 });
  return leaked;
}

export function runAsScript(main: () => Promise<void>, label: string): void {
  main().catch((error: unknown) => {
    console.error(`[${label}] FAILED: ${error instanceof Error ? error.message : String(error)}`);
    if (error instanceof Error && error.stack) console.error(error.stack);
    process.exitCode = 1;
  });
}
