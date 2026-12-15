import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ProcessExecutor } from "../../../server/services/process-executor";
import { LocalCompiler } from "../../../server/services/local-compiler";
import { SketchFileBuilder } from "../../../server/services/sketch-file-builder";
import { spawn } from "node:child_process";
import { Logger } from "../../../shared/logger";

interface LocalCompilerCacheInternals {
  updateCliCache(buildDir: string): Promise<void>;
}

/** Runs a compiled sketch to its end and returns its exit code and stderr (where the serial events go). */
function runExecutable(exeFile: string): Promise<{ code: number | null; stderr: string }> {
return new Promise<{ code: number | null; stderr: string }>((resolve, reject) => {
    const process = spawn(exeFile, [], { stdio: ["ignore", "ignore", "pipe"] });
    let stderr = "";
    // The run takes about 200 ms; under the coverage pass it took more than 5 s, so the bound only
    // catches a hang and stays below the 30 s test timeout.
    const timer = setTimeout(() => {
      process.kill("SIGKILL");
      reject(new Error("simulation timed out"));
    }, 20_000);
    process.stderr?.on("data", (data: Buffer) => { stderr += data.toString(); });
    process.once("error", reject);
    process.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, stderr });
    });
  });
}

describe("LocalCompiler public compile behavior", () => {
  const temporaryDirectories: string[] = [];
  const originalCliCachePath = Reflect.get(LocalCompiler, "CLI_CACHE_PATH");

  afterEach(async () => {
    vi.restoreAllMocks();
    Reflect.set(LocalCompiler, "CLI_CACHE_PATH", originalCliCachePath);
    await Promise.all(temporaryDirectories.map((directory) => rm(directory, { recursive: true, force: true })));
    temporaryDirectories.length = 0;
  });

  async function createSketchWorkspace(): Promise<{
    root: string;
    sketchFile: string;
    executableFile: string;
    coreArchive: string;
  }> {
    const root = await mkdtemp(join(tmpdir(), "unosim-local-compiler-"));
    temporaryDirectories.push(root);
    const sketchFile = join(root, "sketch.cpp");
    const executableFile = join(root, "bin", "sketch");
    const coreArchive = join(root, "core.a");
    await writeFile(sketchFile, "int main() { return 0; }", "utf8");
    await writeFile(coreArchive, "core archive", "utf8");
    return { root, sketchFile, executableFile, coreArchive };
  }

  it("runs Arduino CLI and g++ with the expected arguments and returns an executable", async () => {
    const workspace = await createSketchWorkspace();
    const execute = vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      async (command, args) => {
        if (command === "g++") {
          await writeFile(args[args.indexOf("-o") + 1], "compiled executable", "utf8");
        }
        return { code: 0, stdout: "compile ok", stderr: "" };
      },
    );
    const onProcess = vi.fn();

    await new LocalCompiler().compile(
      workspace.sketchFile,
      workspace.executableFile,
      workspace.coreArchive,
      onProcess,
    );

    expect(execute).toHaveBeenCalledWith(
      "arduino-cli",
      expect.arrayContaining([
        "compile",
        "--fqbn",
        "arduino:avr:uno",
        "--build-path",
      ]),
      expect.objectContaining({ detached: true, stdio: "pipe" }),
    );
    expect(execute).toHaveBeenCalledWith(
      "g++",
      ["-I", workspace.root, workspace.sketchFile, workspace.coreArchive, "-o", workspace.executableFile, "-pthread", "-fmax-errors=50"],
      expect.objectContaining({ detached: true, stdio: "pipe" }),
    );
    expect(onProcess).not.toHaveBeenCalled();
    await expect(readFile(workspace.executableFile, "utf8")).resolves.toBe("compiled executable");
  });

  it("exposes the compile lifecycle through isBusy while ProcessExecutor is active", async () => {
    const workspace = await createSketchWorkspace();
    const originalExecute = ProcessExecutor.prototype.execute;
    const execute = vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      function (this: ProcessExecutor, command, args, options) {
        if (command === "g++") {
          return originalExecute.call(this, command, args, options);
        }
        return Promise.resolve({ code: 0, stdout: "", stderr: "" });
      },
    );
    const compiler = new LocalCompiler();
    const observedBusyStates: boolean[] = [];

    await compiler.compile(
      workspace.sketchFile,
      workspace.executableFile,
      undefined,
      () => observedBusyStates.push(compiler.isBusy),
    );

    expect(execute).toHaveBeenCalledWith(
      "g++",
      ["-I", workspace.root, workspace.sketchFile, "-o", workspace.executableFile, "-pthread", "-fmax-errors=50"],
      expect.objectContaining({ detached: true, stdio: "pipe" }),
    );
    expect(observedBusyStates).toEqual([true]);
    expect(compiler.isBusy).toBe(false);
    await expect(readFile(workspace.executableFile)).resolves.toBeTruthy();
  });

  it("removes a stale executable before compiling again and preserves the new artifact", async () => {
    const workspace = await createSketchWorkspace();
    await mkdir(join(workspace.root, "bin"), { recursive: true });
    await writeFile(workspace.executableFile, "stale executable", "utf8");
    const execute = vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      async (command, args) => {
        if (command === "g++") {
          await writeFile(args[args.indexOf("-o") + 1], "fresh executable", "utf8");
        }
        return { code: 0, stdout: "", stderr: "" };
      },
    );

    await new LocalCompiler().compile(workspace.sketchFile, workspace.executableFile);

    expect(execute).toHaveBeenCalledTimes(2);
    await expect(readFile(workspace.executableFile, "utf8")).resolves.toBe("fresh executable");
  });

  it("normalizes compiler stderr and rejects failed compilation", async () => {
    const workspace = await createSketchWorkspace();
    const diagnostic = "F01_COMPILER_DIAGNOSTIC_SENTINEL";
    vi.spyOn(ProcessExecutor.prototype, "execute").mockResolvedValue({
      code: 1,
      stdout: "",
      stderr: `/tmp/temp/abc123/sketch.cpp:4: error: ${diagnostic}`,
      error: new Error("g++ failed"),
    });
    const errorLog = vi.spyOn(Logger.prototype, "error");

    await expect(
      new LocalCompiler().compile(workspace.sketchFile, workspace.executableFile),
    ).rejects.toThrow(`sketch.ino:4: error: ${diagnostic}`);
    expect(errorLog.mock.calls.flat().join(" ")).not.toContain(diagnostic);
  });

  it("retries a transient compiler failure and succeeds on the second attempt", async () => {
    const workspace = await createSketchWorkspace();
    let compilationAttempts = 0;
    const execute = vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      async (command, args) => {
        if (command === "g++") {
          compilationAttempts += 1;
          if (compilationAttempts === 2) {
            await writeFile(args[args.indexOf("-o") + 1], "retry executable", "utf8");
            return { code: 0, stdout: "", stderr: "" };
          }
          throw new Error("temporary compiler failure");
        }
        return { code: 0, stdout: "", stderr: "" };
      },
    );

    await new LocalCompiler().compile(workspace.sketchFile, workspace.executableFile);

    expect(compilationAttempts).toBe(2);
    expect(execute).toHaveBeenCalledTimes(3);
    await expect(readFile(workspace.executableFile, "utf8")).resolves.toBe("retry executable");
  });

  it("compiles and runs a multi-file sketch whose header includes Arduino.h", async () => {
    const root = await mkdtemp(join(tmpdir(), "unosim-arduino-header-"));
    temporaryDirectories.push(root);

    const files = await new SketchFileBuilder(root).build(
      '#include "header.h"\nvoid setup() { printFromHeader(); }',
      "header-sketch",
      [{
        name: "header.h",
        content: "#pragma once\n#include <Arduino.h>\ninline void printFromHeader() { Serial.println(\"header ok\"); }\n",
      }],
    );

    const originalExecute = ProcessExecutor.prototype.execute;
    vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      function (this: ProcessExecutor, command, args, options) {
        if (command === "arduino-cli") {
          return Promise.resolve({ code: 0, stdout: "", stderr: "" });
        }
        return originalExecute.call(this, command, args, options);
      },
    );

    await new LocalCompiler().compile(files.sketchFile, files.exeFile);

    const simulation = await runExecutable(files.exeFile);

    expect(simulation.code).toBe(0);
    expect(simulation.stderr).toContain("[[SERIAL_EVENT:");
  });

  it("compiles and runs a sketch that prints flash strings with F()", async () => {
    const root = await mkdtemp(join(tmpdir(), "unosim-flash-string-"));
    temporaryDirectories.push(root);
    const files = await new SketchFileBuilder(root).build(
      'void setup() { Serial.begin(115200); Serial.print(F("flash ")); Serial.println(F("ok")); }',
      "flash-string-sketch",
    );
    const originalExecute = ProcessExecutor.prototype.execute;
    vi.spyOn(ProcessExecutor.prototype, "execute").mockImplementation(
      function (this: ProcessExecutor, command, args, options) {
        if (command === "arduino-cli") return Promise.resolve({ code: 0, stdout: "", stderr: "" });
        return originalExecute.call(this, command, args, options);
      },
    );

    await new LocalCompiler().compile(files.sketchFile, files.exeFile);
    const simulation = await runExecutable(files.exeFile);

    expect(simulation.code).toBe(0);
    // Serial events carry the text as Base64; the first 8 characters stand for "flash ", whatever follows.
    expect(simulation.stderr).toContain(Buffer.from("flash ok").toString("base64").slice(0, 8));
  });

  it("reports a missing sketch before invoking the compiler process", async () => {
    const workspace = await createSketchWorkspace();
    await rm(workspace.sketchFile);
    const execute = vi.spyOn(ProcessExecutor.prototype, "execute");

    await expect(
      new LocalCompiler().compile(workspace.sketchFile, workspace.executableFile),
    ).rejects.toThrow("sketch file vanished before g++ spawn");
    expect(execute).toHaveBeenCalledTimes(1);
    expect(execute.mock.calls[0][0]).toBe("arduino-cli");
  });

  it("initializes the CLI cache when its parent directory does not yet exist", async () => {
    const root = await mkdtemp(join(tmpdir(), "unosim-cli-cache-"));
    temporaryDirectories.push(root);
    const buildDir = join(root, "build");
    const sourceArchive = join(buildDir, "core", "core.a");
    const cachePath = join(root, "cache", "cores", "uno-cli-feedback.a");
    await mkdir(dirname(sourceArchive), { recursive: true });
    await writeFile(sourceArchive, "core archive", "utf8");
    Reflect.set(LocalCompiler, "CLI_CACHE_PATH", cachePath);
    const warn = vi.spyOn(Logger.prototype, "warn");

    await (new LocalCompiler() as unknown as LocalCompilerCacheInternals).updateCliCache(buildDir);

    expect((await stat(dirname(cachePath))).isDirectory()).toBe(true);
    const cacheContents = await readFile(cachePath);
    expect(cacheContents.byteLength).toBeGreaterThan(0);
    expect(warn).not.toHaveBeenCalled();
  });

  it("cleans the exact temporary cache file when the final rename fails", async () => {
    const root = await mkdtemp(join(tmpdir(), "unosim-cli-cache-cleanup-"));
    temporaryDirectories.push(root);
    const buildDir = join(root, "build");
    const sourceArchive = join(buildDir, "core", "core.a");
    const cachePath = join(root, "cache", "uno-cli-feedback.a");
    await mkdir(dirname(sourceArchive), { recursive: true });
    await writeFile(sourceArchive, "core archive", "utf8");
    await mkdir(cachePath, { recursive: true });
    await utimes(cachePath, new Date(0), new Date(0));
    Reflect.set(LocalCompiler, "CLI_CACHE_PATH", cachePath);

    await (new LocalCompiler() as unknown as LocalCompilerCacheInternals).updateCliCache(buildDir);

    const cacheEntries = await readdir(dirname(cachePath));
    expect(cacheEntries.filter((entry) => entry.endsWith(".tmp"))).toEqual([]);
  });
});
