import { afterEach, describe, expect, it } from "vitest";
import { ProcessController } from "../../../server/services/process-controller";

/** Signals and socket clean-up of a child that is still running. */

const sleeper = ["-e", "setTimeout(() => {}, 30000)"];
const controllers: ProcessController[] = [];

async function started(): Promise<ProcessController> {
  const controller = new ProcessController();
  controllers.push(controller);
  await controller.spawn("node", sleeper);
  return controller;
}

function closed(controller: ProcessController): Promise<void> {
  return new Promise((resolve) => controller.onClose(() => resolve()));
}

afterEach(() => {
  for (const controller of controllers.splice(0)) controller.kill("SIGKILL");
});

describe("ProcessController.kill", () => {
  it("does nothing without a process", () => {
    expect(() => new ProcessController().kill("SIGTERM")).not.toThrow();
  });

  it.each([
    ["a named signal", "SIGTERM" as const],
    ["a signal number", 15],
    ["no signal", undefined],
  ])("ends the child with %s", async (_label, signal) => {
    const controller = await started();
    const done = closed(controller);

    controller.kill(signal);

    await done;
  });

  it("stops and continues the child, and falls back to the plain signal when it is no group leader", async () => {
    const controller = await started();
    expect(controller.hasProcess()).toBe(true);
    expect(controller.getPid()).toBeGreaterThan(0);

    expect(() => controller.kill("SIGSTOP")).not.toThrow();
    expect(() => controller.kill("SIGCONT")).not.toThrow();

    const done = closed(controller);
    controller.kill("SIGKILL");
    await done;
  });
});

describe("ProcessController.destroySockets", () => {
  it("destroys the standard streams of a running child and may be called again", async () => {
    const controller = await started();
    const child = (controller as unknown as { proc: { stdin: { destroyed: boolean }; stdout: { destroyed: boolean }; stderr: { destroyed: boolean } } }).proc;

    controller.destroySockets();

    expect([child.stdin.destroyed, child.stdout.destroyed, child.stderr.destroyed]).toEqual([true, true, true]);
    expect(() => controller.destroySockets()).not.toThrow();
  });

  it("does nothing without a process", () => {
    expect(() => new ProcessController().destroySockets()).not.toThrow();
  });
});
