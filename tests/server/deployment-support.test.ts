import { EventEmitter } from "node:events";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

type Reply = { code?: number; stdout?: string; stderr?: string };
const replies = vi.hoisted(() => ({ handler: (_command: string, _args: string[]): Reply => ({}) }));

vi.mock("node:child_process", () => ({
  spawn: (command: string, args: string[]) => {
    const child = new EventEmitter() as EventEmitter & { stdout: EventEmitter; stderr: EventEmitter };
    child.stdout = new EventEmitter();
    child.stderr = new EventEmitter();
    queueMicrotask(() => {
      try {
        const reply = replies.handler(command, args);
        if (reply.stdout) child.stdout.emit("data", Buffer.from(reply.stdout));
        if (reply.stderr) child.stderr.emit("data", Buffer.from(reply.stderr));
        child.emit("close", reply.code ?? 0, null);
      } catch (error) {
        child.emit("error", error);
      }
    });
    return child;
  },
}));

import {
  assertGatewayContainerRunning,
  assertPortFree,
  isPortAnswering,
  listeningGatewaySockets,
  printGatewayDiagnostics,
  startTrace,
  waitForGatewayReadiness,
} from "../../scripts/deployment/deployment-support";

const SS_OUTPUT = [
  "State  Recv-Q Send-Q Local Address:Port Peer Address:PortProcess",
  'LISTEN 0      4096       127.0.0.2:443       0.0.0.0:*    users:(("docker-proxy",pid=7,fd=4))',
  "LISTEN 0      4096         0.0.0.0:22        0.0.0.0:*",
  "LISTEN 0      4096       127.0.0.1:3000      0.0.0.0:*",
].join("\n");

/** Answers the commands of the helpers: `compose ps -q`, `docker inspect`, logs, `ss`, `docker ps`. */
function answers(options: { containerId?: string; state?: string; logs?: string; sudoWorks?: boolean }): void {
  replies.handler = (command, args) => {
    if (command === "sudo") return options.sudoWorks === false ? { code: 1 } : { stdout: SS_OUTPUT };
    if (command === "ss") return { stdout: SS_OUTPUT };
    if (command === "ps") return { stdout: "  PID ELAPSED ARGS\n 11 5 /usr/bin/docker-proxy -host-ip 127.0.0.2\n 12 5 /bin/bash\n" };
    if (command === "docker" && args[0] === "inspect") return { stdout: `${options.state ?? "running 0"}\n` };
    if (command === "docker" && args[0] === "ps") return { stdout: "gw Up 3 seconds 127.0.0.2:443->443/tcp\n" };
    return {};
  };
}

const composeWith = (options: Parameters<typeof answers>[0]) =>
  vi.fn(async (args: string[]) => {
    if (args.includes("-q")) return { code: 0, stdout: options.containerId === undefined ? "abc123\n" : `${options.containerId}\n`, stderr: "" };
    if (args[0] === "logs") return { code: 0, stdout: options.logs ?? "", stderr: "" };
    return { code: 0, stdout: "NAME STATUS\ngw Exited (1)\n", stderr: "" };
  });

describe("gateway diagnostics helpers", () => {
  beforeEach(() => answers({}));
  afterEach(() => vi.restoreAllMocks());

  it("lists the sockets of the gateway ports with their process and leaves the others out", async () => {
    const listing = await listeningGatewaySockets();

    expect(listing).toContain("State");
    expect(listing).toContain("127.0.0.2:443");
    expect(listing).toContain("docker-proxy");
    expect(listing).toContain("127.0.0.1:3000");
    expect(listing).not.toContain(":22 ");
  });

  it("falls back to ss without sudo", async () => {
    answers({ sudoWorks: false });

    expect(await listeningGatewaySockets()).toContain("127.0.0.2:443");
  });

  it("says that a gateway container was never created", async () => {
    await expect(assertGatewayContainerRunning(composeWith({ containerId: "" }), "gw")).rejects.toThrow(/never created/);
  });

  it("fails with the exit code and the log of an exited gateway container", async () => {
    answers({ state: "exited 1" });
    const compose = composeWith({ logs: "nginx: [emerg] bind() to 127.0.0.2:443 failed (98: Address in use)" });

    await expect(assertGatewayContainerRunning(compose, "gw")).rejects.toThrow(/exited \(exit code 1\)[\s\S]*Address in use/);
  });

  it("accepts a running container", async () => {
    answers({ state: "running 0" });

    await expect(assertGatewayContainerRunning(composeWith({}), "gw")).resolves.toBeUndefined();
  });

  it("ends the readiness wait at once when the container has exited, without asking the gateway", async () => {
    answers({ state: "exited 1" });
    const started = Date.now();

    await expect(
      waitForGatewayReadiness(composeWith({ logs: "boom" }), "gw", { port: 1, ca: Buffer.alloc(0) }, "gateway readiness", 60_000),
    ).rejects.toThrow(/exited[\s\S]*boom/);

    expect(Date.now() - started).toBeLessThan(5_000);
  });

  it("prints the container states, the log, the sockets before and after, the Docker ports and the processes", async () => {
    answers({});
    const printed: string[] = [];
    vi.spyOn(console, "error").mockImplementation((message: string) => { printed.push(String(message)); });

    await printGatewayDiagnostics("probe", composeWith({ logs: "gateway log line" }), "gw", "BEFORE-SNAPSHOT");

    const text = printed.join("\n");
    expect(text).toContain("compose ps -a");
    expect(text).toContain("gateway log line");
    expect(text).toContain("BEFORE-SNAPSHOT");
    expect(text).toContain("127.0.0.2:443");
    expect(text).toContain("published Docker ports");
    expect(text).toContain("docker-proxy");
    expect(text).not.toContain("/bin/bash");
  });

  it("keeps printing when one source is unavailable", async () => {
    replies.handler = () => { throw new Error("no such command"); };
    const printed: string[] = [];
    vi.spyOn(console, "error").mockImplementation((message: string) => { printed.push(String(message)); });

    await printGatewayDiagnostics("probe", async () => { throw new Error("compose is gone"); }, "gw");

    expect(printed.some((line) => line.includes("unavailable"))).toBe(true);
  });
});

describe("timeline of a deployment run", () => {
  let directory: string;
  beforeEach(async () => {
    answers({});
    directory = await mkdtemp(join(tmpdir(), "unosim-trace-"));
  });
  afterEach(() => rm(directory, { recursive: true, force: true }));

  it("writes the events and samples of the sockets and containers with time stamps", async () => {
    const file = join(directory, "trace.log");
    const trace = startTrace(file, 5);

    trace.event("compose up starts");
    await new Promise((resolve) => setTimeout(resolve, 60));
    await trace.stop();

    const text = await readFile(file, "utf8");
    expect(text).toMatch(/^\d{4}-\d\d-\d\dT[\d:.]+Z EVENT compose up starts$/m);
    expect(text).toContain("SAMPLE");
    expect(text).toContain("127.0.0.2:443");
    expect(text).toContain("gw Up 3 seconds");
  });
});

describe("assertPortFree", () => {
  /** Holds a port, checks that it counts as taken, and returns it released. */
  async function releasedPort(): Promise<number> {
    const server = createServer();
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const taken = (server.address() as { port: number }).port;
    try {
      await expect(assertPortFree(taken)).rejects.toThrow(`127.0.0.1:${taken}`);
      await expect(assertPortFree(taken, "127.0.0.1")).rejects.toThrow(/unavailable/);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
    return taken;
  }

  it("accepts a free port and names the address of one that is taken", async () => {
    // Test files running in parallel can be given the released port at once, so a conflict there proves nothing:
    // try again with another port. A helper that rejects free ports still fails every attempt.
    const conflicts: string[] = [];
    let accepted = false;
    while (!accepted && conflicts.length < 5) {
      const port = await releasedPort();
      accepted = await assertPortFree(port).then(
        () => true,
        (error: unknown) => {
          conflicts.push(String(error));
          return false;
        },
      );
    }
    expect(accepted, conflicts.join("\n")).toBe(true);
  });
});

describe("isPortAnswering", () => {
  it("is true while something listens and false after it stopped", async () => {
    // As above, a parallel test file can be given the released port at once and answer there: try again with
    // another port. A helper that always says true still fails every attempt.
    const stillAnswering: number[] = [];
    let stopped = false;
    while (!stopped && stillAnswering.length < 5) {
      const server = createServer();
      await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
      const port = (server.address() as { port: number }).port;
      try {
        expect(await isPortAnswering(port)).toBe(true);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      stopped = !(await isPortAnswering(port));
      if (!stopped) stillAnswering.push(port);
    }
    expect(stopped, `still answering after release: ${stillAnswering.join(", ")}`).toBe(true);
  });
});
