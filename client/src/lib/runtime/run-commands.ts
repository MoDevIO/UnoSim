import type { RuntimeHub } from "./runtime-hub";
import type { SimulationRuntime } from "./simulation-runtime";

/** The commands of the current run; they go to the runtime of that run (SSOT SimulationRuntime, Anbindung an die Controller). */
export interface RunCommands {
  /** The runtime of the current (or latest) run: the browser emulation while it runs, the host mock otherwise. */
  active(): SimulationRuntime | undefined;
  pause(): void;
  resume(): void;
  stop(): void;
  /** Serial input to a hardware serial port (0 = `Serial`). */
  sendSerial(text: string, port?: number): void;
  /** A digital input: 0 or 1. */
  setPin(pin: number, value: number): void;
  /** An analog input value 0–1023. */
  setAnalog(pin: number, value: number): void;
}

/** A command the browser runtime took, for the debug log (the host mock's go out as messages and are logged there). */
export type BrowserCommandLog = (command: string, detail: Record<string, unknown>) => void;

interface RunCommandOptions {
  readonly hub: Pick<RuntimeHub, "active" | "peek">;
  readonly hostMock: SimulationRuntime;
  readonly logBrowserCommand?: BrowserCommandLog;
}

export function createRunCommands({ hub, hostMock, logBrowserCommand }: RunCommandOptions): RunCommands {
  const browser = () => (hub.active === "browser" ? hub.peek() : undefined);
  const active = () => browser() ?? (hub.active === "browser" ? undefined : hostMock);
  /** Runs the command on the active runtime and logs it when the browser runtime took it. */
  const run = (command: string, detail: Record<string, unknown>, call: (runtime: SimulationRuntime) => void) => {
    const inBrowser = browser();
    if (inBrowser) {
      call(inBrowser);
      logBrowserCommand?.(command, detail);
      return;
    }
    const runtime = active();
    if (runtime) call(runtime);
  };
  return {
    active,
    pause: () => active()?.pause(),
    resume: () => active()?.resume(),
    stop: () => active()?.stop(),
    sendSerial: (text, port = 0) => run("serial_input", { data: text, port }, (runtime) => runtime.sendSerial(text, port)),
    setPin: (pin, value) => run("set_pin_value", { pin, value }, (runtime) => runtime.setPin(pin, value)),
    setAnalog: (pin, value) => run("set_analog", { pin, value }, (runtime) => runtime.setAnalog(pin, value)),
  };
}
