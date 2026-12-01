import { describe, expect, it, vi } from "vitest";
import type { RuntimeKind } from "@shared/boards";
import { createRunCommands } from "../../../../client/src/lib/runtime/run-commands";
import type { SimulationRuntime } from "../../../../client/src/lib/runtime/simulation-runtime";

function fakeRuntime(kind: RuntimeKind) {
  return {
    kind,
    pause: vi.fn(), resume: vi.fn(), stop: vi.fn(), reset: vi.fn(),
    sendSerial: vi.fn(), setPin: vi.fn(), setAnalog: vi.fn(),
  } as unknown as SimulationRuntime & Record<"pause" | "resume" | "stop" | "sendSerial" | "setPin" | "setAnalog", ReturnType<typeof vi.fn>>;
}

function setup(active: RuntimeKind | undefined, browserLoaded = true) {
  const browser = fakeRuntime("browser");
  const hostMock = fakeRuntime("host-mock");
  const logBrowserCommand = vi.fn();
  const hub = { active, peek: () => (browserLoaded ? browser : undefined) };
  const commands = createRunCommands({ hub, hostMock, logBrowserCommand });
  return { commands, browser, hostMock, logBrowserCommand };
}

describe("createRunCommands", () => {
  it("sends the commands of a browser run to the browser runtime and logs serial and pin commands", () => {
    const { commands, browser, hostMock, logBrowserCommand } = setup("browser");

    commands.pause();
    commands.resume();
    commands.sendSerial("hi", 2);
    commands.setPin(7, 1);
    commands.setAnalog(14, 512);
    commands.stop();

    expect(commands.active()).toBe(browser);
    expect(browser.pause).toHaveBeenCalledOnce();
    expect(browser.resume).toHaveBeenCalledOnce();
    expect(browser.sendSerial).toHaveBeenCalledWith("hi", 2);
    expect(browser.setPin).toHaveBeenCalledWith(7, 1);
    expect(browser.setAnalog).toHaveBeenCalledWith(14, 512);
    expect(browser.stop).toHaveBeenCalledOnce();
    expect(logBrowserCommand.mock.calls).toEqual([
      ["serial_input", { data: "hi", port: 2 }],
      ["set_pin_value", { pin: 7, value: 1 }],
      ["set_analog", { pin: 14, value: 512 }],
    ]);
    expect(hostMock.stop).not.toHaveBeenCalled();
  });

  it.each([["host-mock" as const], [undefined]])("sends everything else to the host mock (active: %s), without the browser log", (active) => {
    const { commands, browser, hostMock, logBrowserCommand } = setup(active);

    commands.sendSerial("hi");
    commands.setPin(7, 0);
    commands.setAnalog(14, 100);
    commands.pause();

    expect(commands.active()).toBe(hostMock);
    expect(hostMock.sendSerial).toHaveBeenCalledWith("hi", 0);
    expect(hostMock.setPin).toHaveBeenCalledWith(7, 0);
    expect(hostMock.setAnalog).toHaveBeenCalledWith(14, 100);
    expect(hostMock.pause).toHaveBeenCalledOnce();
    expect(browser.sendSerial).not.toHaveBeenCalled();
    expect(logBrowserCommand).not.toHaveBeenCalled();
  });

  it("drops the commands of a browser run whose runtime has not loaded yet, instead of sending them to the server", () => {
    const { commands, hostMock } = setup("browser", false);

    commands.sendSerial("hi");
    commands.stop();

    expect(commands.active()).toBeUndefined();
    expect(hostMock.sendSerial).not.toHaveBeenCalled();
    expect(hostMock.stop).not.toHaveBeenCalled();
  });
});
