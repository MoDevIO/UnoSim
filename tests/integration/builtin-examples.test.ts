import { randomUUID } from "node:crypto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildSimulationImage, loadSimulationImage, runHeadless } from "../../packages/avr-emulator/src/index";
import { ArduinoCompiler } from "../../server/services/arduino-compiler";
import { getBoard } from "../../shared/boards";

type RunOptions = { simMs: number; events?: unknown[]; expectState?: unknown[]; eeprom?: Uint8Array };

/** The general built-in examples on the Uno, with the stimuli their "Try it" comments name. */
const CASES: readonly (RunOptions & { name: string; output?: string[] })[] = [
  { name: "01-blink", simMs: 600, expectState: [[100, "pin", 13, "OUTPUT", 1], [350, "pin", 13, "OUTPUT", 0], [550, "pin", 13, "OUTPUT", 1]] },
  {
    name: "02-button", simMs: 400, events: [[100, "pin", 2, 0], [250, "pin", 2, 1]],
    output: ["released", "pressed", "released"], expectState: [[150, "pin", 13, "OUTPUT", 1], [300, "pin", 13, "OUTPUT", 0]],
  },
  {
    name: "03-dimmer", simMs: 200, events: [[0, "adcVolts", 0, 2.5], [100, "adcVolts", 0, 5]],
    output: ["A0 = 512  ->  PWM = 127", "A0 = 1023  ->  PWM = 255"], expectState: [[50, "pwm", 9, 127]],
  },
  {
    name: "07-data-types", simMs: 100,
    output: ["sizeof(int)    = 2", "sizeof(long)   = 4", "sizeof(double) = 4", "int  32767 + 1 = -32768", "byte   255 + 1 = 0", "unsigned long max + 1 = 0", "1.0 / 3 = 0.3333333492"],
  },
  {
    name: "09-interrupt-counter", simMs: 4200, events: [[100, "pin", 2, 0], [150, "pin", 2, 1], [200, "pin", 2, 0], [250, "pin", 2, 1], [2500, "pin", 2, 0]],
    output: ["Click pin 2 while I sleep...", "Clicks so far: 4", "Clicks so far: 5"],
  },
  {
    name: "10-timer-blink", simMs: 1300, output: ["Timer1 blinks the LED. loop() is empty."],
    expectState: [[400, "pin", 13, "OUTPUT", 0], [600, "pin", 13, "OUTPUT", 1], [1100, "pin", 13, "OUTPUT", 0]],
  },
  {
    name: "13-traffic-light", simMs: 9000, events: [[1000, "pin", 2, 0], [1500, "pin", 2, 1]],
    output: ["Phase: cars go", "Button pressed: a pedestrian is waiting", "Phase: cars stop", "Phase: pedestrians walk", "Phase: cars get ready", "Phase: cars go"],
    expectState: [
      [1500, "pin", 10, "OUTPUT", 1], [1500, "pin", 7, "OUTPUT", 1],
      [2500, "pin", 11, "OUTPUT", 1], [2500, "pin", 10, "OUTPUT", 0],
      [4000, "pin", 12, "OUTPUT", 1], [4000, "pin", 6, "OUTPUT", 1], [4000, "pin", 7, "OUTPUT", 0],
      [8000, "pin", 12, "OUTPUT", 1], [8000, "pin", 11, "OUTPUT", 1], [8000, "pin", 7, "OUTPUT", 1],
      [8800, "pin", 10, "OUTPUT", 1], [8800, "pin", 12, "OUTPUT", 0],
    ],
  },
];

const lines = (serial: string): string[] => serial.split(/\r?\n/).filter(Boolean);
const visible = (text: string): string => text.replaceAll(/\x1b\[[0-9;]*[A-Za-z]/g, "");

describe.concurrent("built-in examples on the Uno + browser emulation (real toolchain)", () => {
  let compiler: ArduinoCompiler;
  let root: string;

  beforeAll(async () => {
    compiler = new ArduinoCompiler();
    root = await mkdtemp(join(tmpdir(), "unosim-builtin-it-"));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function run(name: string, options: RunOptions) {
    // A general example is a single `<name>.ino` or the folder `<name>/` holding `<name>.ino` and its headers.
    const folder = resolve(__dirname, `../../public/examples/${name}`);
    const folderExample = existsSync(folder);
    const code = readFileSync(folderExample ? join(folder, `${name}.ino`) : `${folder}.ino`, "utf8");
    const headers = folderExample
      ? readdirSync(folder).filter((file) => file.endsWith(".h")).map((file) => ({ name: file, content: readFileSync(join(folder, file), "utf8") }))
      : undefined;
    const result = await compiler.compile(`// ${randomUUID()}\n${code}`, headers, undefined, {
      board: "uno",
      fqbn: getBoard("uno").fqbn,
      buildPath: join(root, randomUUID()),
      hexCacheDir: join(root, "hex-cache"),
    });
    expect(result.errors).toEqual([]);
    // The artifact carries the ELF symbols the stack check needs.
    const image = loadSimulationImage(result.artifact ?? buildSimulationImage({ board: "uno", hex: result.binary!.toString("utf8") }));
    const run = runHeadless(image, options as Parameters<typeof runHeadless>[1]);
    return { ...run, text: run.serial.get(0) ?? "" };
  }

  it.each(CASES)("$name behaves as its comment says", async ({ name, output, ...options }) => {
    const result = await run(name, options);

    expect(result.diagnostics).toEqual([]);
    expect(result.checks.filter((check) => !check.ok)).toEqual([]);
    expect(result.checks).toHaveLength(options.expectState?.length ?? 0);
    if (output) expect(lines(result.text)).toEqual(output);
  });

  it("04-serial-chat answers a number and overflows an int at 200", async () => {
    const result = await run("04-serial-chat", { simMs: 500, events: [[100, "serial", "13\n"], [300, "serial", "200\n"]] });
    const answer = lines(result.text);

    expect(answer.slice(0, 4)).toEqual(["Send me a number!", "13 = 0b1101 = 0xD", "13 * 13 = 169", "200 = 0b11001000 = 0xC8"]);
    expect(answer[4]).toMatch(/^200 \* 200 = -?\d+$/);
    expect(answer[4]).not.toBe("200 * 200 = 40000");
  });

  it("05-plotter-waves prints three named curves per line", async () => {
    const plot = lines((await run("05-plotter-waves", { simMs: 100 })).text);

    expect(plot[0]).toBe("sine:0.00,cosine:20.00,saw:-100.00");
    expect(plot.length).toBeGreaterThanOrEqual(4);
    for (const line of plot) expect(line).toMatch(/^sine:-?\d+\.\d\d,cosine:-?\d+\.\d\d,saw:-?\d+\.\d\d$/);
  });

  it("06-terminal-dashboard redraws in place and shows A0, pin 2 and the loop rate", async () => {
    const result = await run("06-terminal-dashboard", { simMs: 1300, events: [[0, "adcVolts", 0, 3.5], [600, "pin", 2, 0]] });
    const frames = result.text.split("\x1b[H");
    const last = visible(frames.at(-1) ?? "");

    expect(result.text.startsWith("\x1b[2J\x1b[H")).toBe(true);
    expect(frames.length).toBeGreaterThanOrEqual(6);
    expect(last).toContain("uptime 00:01");
    expect(last).toContain("3.50 V");
    expect(last).toContain("pin 2   pressed");
    expect(last).toMatch(/loop\(\) {2}[1-9]\d* runs per second/);
  });

  it("08-speed-test measures digitalWrite() and PORTB in the times of a real Uno", async () => {
    const [slow, fast, ratio] = lines((await run("08-speed-test", { simMs: 100 })).text);
    const each = (line = ""): number => Number(/= ([\d.]+) us each$/.exec(line)?.[1]);

    expect(each(slow)).toBeGreaterThan(3);
    expect(each(slow)).toBeLessThan(4.5);
    expect(each(fast)).toBeGreaterThan(0.1);
    expect(each(fast)).toBeLessThan(0.3);
    expect(ratio).toMatch(/^PORTB is 1\d\.\d times faster$/);
  });

  it("11-eeprom-boot-counter counts the starts across runs that share the EEPROM", async () => {
    const first = await run("11-eeprom-boot-counter", { simMs: 50 });
    const second = await run("11-eeprom-boot-counter", { simMs: 50, eeprom: first.eeprom });

    expect(lines(first.text)[0]).toBe("This sketch has been started 1 time.");
    expect(lines(second.text)[0]).toBe("This sketch has been started 2 times.");
  });

  it("12-stack-overflow reports the stack running into the global variables", async () => {
    const result = await run("12-stack-overflow", { simMs: 5000 });

    expect(result.text).toContain("depth 46: 88 bytes free");
    expect(result.diagnostics[0]).toMatchObject({ kind: "stack-overflow", region: "bss" });
  });

  it("14-vector-star clears the screen once and redraws every frame in color from the top left", async () => {
    const result = await run("14-vector-star", { simMs: 3000 });
    const frames = result.text.split("\x1b[H").slice(1);

    expect(result.diagnostics).toEqual([]);
    expect(result.text.startsWith("\x1b[2J\x1b[H")).toBe(true);
    expect(frames.length).toBeGreaterThanOrEqual(2);
    const firstFrame = frames[0].split(/\r?\n/);
    const rows = firstFrame.map((row) => row.replaceAll(/\x1b\[[0-9;]*m/g, ""));
    expect(rows.slice(0, 25).every((row) => row.length === 50)).toBe(true);
    expect(firstFrame.join("\n")).toContain("\x1b[97m+");
    expect(firstFrame.join("\n")).toContain("\x1b[93m*");
    expect(rows[25]).toBe("Angle: 0.0 deg   moon to tip: 14.21\x1b[K");
  });

  it("15-meteor-dodge draws the field, ends with a hit and keeps the best score", async () => {
    // Pin 3 LOW: you steer. Without it the autopilot dodges the meteors.
    const result = await run("15-meteor-dodge", { simMs: 10_000, events: [[0, "pin", 3, 0], [0, "adcVolts", 0, 3.5]] });
    const frames = result.text.split("\x1b[H").slice(1).map(visible);
    const last = frames.at(-1)?.split(/\r?\n/) ?? [];

    expect(result.diagnostics).toEqual([]);
    expect(last[0]).toBe("+---------------------+");
    expect(last.slice(1, 15).every((row) => /^\|.{21}\|$/.test(row))).toBe(true);
    expect(last[14]).toContain("X");
    expect(last[17]).toBe("Hit! Click pin 2 for a new game.");
    const score = Number(/^Score: (\d+)/.exec(last[16] ?? "")?.[1]);
    expect(score).toBeGreaterThan(0);
    expect(result.eeprom[10]).toBe(0x5a);
    expect(result.eeprom[11] | (result.eeprom[12] << 8)).toBe(score);
  });

  it("15-meteor-dodge starts with an autopilot that dodges every meteor and leaves the best score alone", async () => {
    const result = await run("15-meteor-dodge", { simMs: 20_000, events: [[0, "adcVolts", 1, 0]] });
    // The last frame may be cut off by the end of the simulation.
    const frames = result.text.split("\x1b[H").slice(1, -1).map(visible);
    const last = frames.at(-1)?.split(/\r?\n/) ?? [];

    expect(result.diagnostics).toEqual([]);
    expect(last[17]).toBe("Autopilot, 0% human. Click pin 3 to steer.");
    expect(frames.some((frame) => frame.includes("Hit!"))).toBe(false);
    expect(Number(/^Score: (\d+)/.exec(last[16] ?? "")?.[1])).toBeGreaterThan(25);
    expect(frames.some((frame) => frame.includes("Shields: 1"))).toBe(true);
    expect(result.eeprom[10]).toBe(0xff);
  });
});

describe("built-in example 16 on the Mega 2560 + browser emulation (real toolchain)", () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), "unosim-builtin-mega-it-"));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it("16-mega-four-ports sends on all four ports and answers Serial2 in capitals", async () => {
    const code = readFileSync(resolve(__dirname, "../../public/examples/16-mega-four-ports/16-mega-four-ports.ino"), "utf8");
    const result = await new ArduinoCompiler().compile(`// ${randomUUID()}\n${code}`, undefined, undefined, {
      board: "mega2560",
      fqbn: getBoard("mega2560").fqbn,
      buildPath: join(root, randomUUID()),
      hexCacheDir: join(root, "hex-cache"),
    });
    expect(result.errors).toEqual([]);
    const image = loadSimulationImage(result.artifact ?? buildSimulationImage({ board: "mega2560", hex: result.binary!.toString("utf8") }));
    const run = runHeadless(image, { simMs: 2200, events: [[500, "serial", "hello\n", 2]] } as Parameters<typeof runHeadless>[1]);
    const port = (index: number) => lines(run.serial.get(index) ?? "");

    expect(run.diagnostics).toEqual([]);
    expect(port(0)).toEqual(["Serial: the USB port. Click Serial1 to Serial3 above.", "Serial2 received: HELLO"]);
    expect(port(1)).toEqual(["Serial1: TX on pin 18, RX on pin 19"]);
    expect(port(2)).toEqual(["Serial2: send me a word, I answer in capitals", "HELLO"]);
    expect(port(3)).toEqual(["Serial3: I count the seconds", "seconds: 1", "seconds: 2"]);
  });
});
