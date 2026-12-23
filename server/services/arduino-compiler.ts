//arduino-compiler.ts

import { mkdtemp, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { Logger } from "@shared/logger";
import type { IOPinRecord } from "@shared/schema";
import type { CompilationError, CompilationResult } from "@shared/compilation-result";
import { CodeParser } from "@shared/code-parser";
import type { SourceProject } from "@shared/source-project";
import { detectSketchEntrypoints } from "@shared/utils/sketch-validation";
import { getFastTmpBaseDir } from "@shared/utils/temp-paths";
import { reservedNamesValidator } from "@shared/reserved-names-validator";
import { getUnifiedGatekeeper, TaskPriority } from "./unified-gatekeeper";
import { ProcessExecutor } from "./process-executor";
import { config } from "../config";
import { resolvePathWithinRoot } from "../security/safe-paths";
import {
  ensureTempDirs,
  cleanupSketchDirs,
  robustCleanupDir,
} from "./compiler/temp-fs";
import {
  writeBinaryToStorage,
  writeOutputToCache,
  writeHexToCache,
  runHexCacheCleanupThrottled,
  checkCacheHits,
} from "./compiler/cache-manager";
import { processHeaderIncludes } from "./compiler/header-processor";
import { findUnsafeIncludes } from "./compiler/include-guard";
import { FIXED_BUILD_FLAGS, type CLICompileConfig, type CLICompileResult } from "./compiler/cli-runner";
import { arduinoToolchain } from "./compiler/toolchain";
import { buildSketchHash, libraryIdentity } from "./workers/compile-worker-utils";
import { type BoardId, findBoardByFqbn } from "@shared/boards";
import type { SimulationArtifact } from "@shared/simulation-artifact";
import { type BuildRecord, buildArtifact, readBuildRecord, writeBuildRecord } from "./compiler/artifact-builder";
import { type BuildIdentity, buildIdOf, createBuildIdentity } from "./compiler/build-identity";
import { readToolchainInfo } from "./compiler/toolchain-info";
import { SKETCH_FILE_MACRO_PROPERTY } from "./compiler/library-build-flags";
import type { ResolvedLibrary } from "@shared/libraries";

function buildCompileSourceProject(
  code: string,
  headers: Array<{ name: string; content: string }> = [],
  entryFile = "sketch.ino",
): SourceProject {
  const files: Record<string, string> = { [entryFile]: code };
  for (const header of headers) files[header.name] = header.content;
  return { entryFile, files };
}

export interface CompileRequestOptions {
  entryFile?: string;
  /** Catalog board the request compiles for; `fqbn` then is its FQBN. */
  board?: BoardId;
  fqbn?: string;
  /** Resolved project library packages (SSOT Libraries §10). */
  libraries?: readonly ResolvedLibrary[];
  sketchHash?: string;
  coreFingerprint?: string;
  buildPath?: string;
  buildCachePath?: string;
  hexCacheDir?: string;
}

/** What a compile step contributes to the result; the parser findings are added once, for every outcome. */
type CompileOutcome = Omit<CompilationResult, "parserMessages" | "ioRegistry">;

/** The paths of one compile. All of them are removed afterwards. */
interface CompileWorkspace {
  readonly baseTempDir: string;
  readonly sketchDir: string;
  readonly sketchFile: string;
  /**
   * One build directory per compile, removed afterwards: the HEX lives on in the
   * caches. Without --build-path arduino-cli would keep a directory per (random)
   * sketch path in its own cache.
   */
  readonly buildPath: string;
}

interface CompileJob {
  readonly code: string;
  readonly headers?: Array<{ name: string; content: string }>;
  readonly options?: CompileRequestOptions;
  readonly sketchHash: string;
  readonly hexCacheDir: string;
  readonly startedAt: bigint;
}

function failedOutcome(stderr: string | undefined, errors: CompilationError[] = []): CompileOutcome {
  return { success: false, output: "", stderr, errors, arduinoCliStatus: "error" };
}

export class ArduinoCompiler {
  private readonly tempDir = join(process.cwd(), "temp");
  private readonly logger = new Logger("ArduinoCompiler");
  private readonly processExecutor = new ProcessExecutor();
  /** Backend or compile sandbox, by profile (plan P2.4). */
  private readonly toolchain = arduinoToolchain();
  private readonly defaultFqbn = config.compilation.fqbn;
  private readonly defaultBuildCacheDir = config.compilation.cacheDir;
  // Hex and binary outputs use the shared storage dir (storage/cache) so that
  // both worker-pool compiles and direct-compiler compiles share the same cache.
  private readonly defaultBinaryStorageDir = join(config.compilation.buildCacheDir, "binaries");
  private readonly defaultHexCacheDir = join(config.compilation.buildCacheDir, "hex-cache");
  private readonly defaultBuildCachePath = join(this.defaultBuildCacheDir, "build-cache");

  static async create(): Promise<ArduinoCompiler> {
    const instance = new ArduinoCompiler();
    ensureTempDirs({
      tempDir: instance.tempDir,
      hexCacheDir: instance.defaultHexCacheDir,
      buildCachePath: instance.defaultBuildCachePath,
      binaryStorageDir: instance.defaultBinaryStorageDir,
    });
    return instance;
  }

  /** Same identity as the compile worker, so both paths share cache entries and headers count. */
  private buildSketchHash(
    code: string,
    headers: Array<{ name: string; content: string }> | undefined,
    options?: CompileRequestOptions,
  ): string {
    return options?.sketchHash
      ?? buildSketchHash({ code, headers, entryFile: options?.entryFile, ...(options?.libraries ? { libraries: options.libraries } : {}) }, options?.fqbn || this.defaultFqbn);
  }

  /**
   * Validates that the sketch contains required entry points (setup and loop).
   * Returns { hasSetup, hasLoop } and error message if validation fails.
   */
  private validateSketchEntrypoints(code: string): {
    valid: boolean;
    hasSetup: boolean;
    hasLoop: boolean;
    errorMessage?: string;
  } {
    const { hasSetup, hasLoop } = detectSketchEntrypoints(code);

    if (!hasSetup || !hasLoop) {
      const missingFunctions = [];
      if (!hasSetup) missingFunctions.push("setup()");
      if (!hasLoop) missingFunctions.push("loop()");

      return {
        valid: false,
        hasSetup,
        hasLoop,
        errorMessage: `Missing Arduino functions: ${missingFunctions.join(" and ")}\n\nArduino sketches require:\n- void setup() { }\n- void loop() { }`,
      };
    }

    return { valid: true, hasSetup, hasLoop };
  }









  async compile(
    code: string,
    headers?: Array<{ name: string; content: string }>,
    tempRoot?: string,
    options?: CompileRequestOptions,
  ): Promise<CompilationResult> {
    // GATEKEEPER: Acquire a compile slot to prevent race conditions
    const release = await getUnifiedGatekeeper().acquireCompileSlot(
      TaskPriority.NORMAL,
      30000,
      "arduino-compiler",
    );

    try {
      return await this.compileInternal(code, headers, tempRoot, options);
    } finally {
      release();
    }
  }

  /**
   * Internal compile implementation (wrapped by compile with gatekeeper)
   * Orchestrates compilation by delegating to helper functions for clarity.
   */
  private async compileInternal(
    code: string,
    headers?: Array<{ name: string; content: string }>,
    tempRoot?: string,
    options?: CompileRequestOptions,
  ): Promise<CompilationResult> {
    const workspace = await this.createWorkspace(tempRoot, options);

    // Pre-compilation validation and parsing
    const parser = new CodeParser(undefined, undefined, options?.board);
    const sourceProject = buildCompileSourceProject(code, headers, options?.entryFile);
    const parserMessages = [
      ...parser.parseAllProject(sourceProject),
      ...reservedNamesValidator.validateReservedNames(code),
    ];
    const ioRegistry: IOPinRecord[] = [];
    const job: CompileJob = {
      code,
      headers,
      options,
      sketchHash: this.buildSketchHash(code, headers, options),
      hexCacheDir: options?.hexCacheDir || this.defaultHexCacheDir,
      startedAt: process.hrtime.bigint(),
    };

    try {
      const outcome = this.rejectSketch(code, sourceProject) ?? await this.buildSketch(job, workspace);
      return { ...outcome, parserMessages, ioRegistry };
    } catch (error) {
      const outcome = failedOutcome(`Compilation failed: ${error instanceof Error ? error.message : String(error)}`);
      return { ...outcome, parserMessages, ioRegistry };
    } finally {
      await robustCleanupDir(workspace.buildPath);
      await this._cleanupSketchDirs(workspace.sketchDir, workspace.baseTempDir, tempRoot);
    }
  }

  private async createWorkspace(tempRoot?: string, options?: CompileRequestOptions): Promise<CompileWorkspace> {
    const sketchId = randomUUID();

    // Ensure provided tempRoot exists (important for Worker pool and deterministic tests)
    if (tempRoot) {
      await mkdir(tempRoot, { recursive: true }).catch(() => {});
    }

    // use a unique temporary directory per-call to avoid state conflicts
    const baseTempDir =
      tempRoot || (await mkdtemp(join(getFastTmpBaseDir(), "unosim-")));

    const sketchDir = resolvePathWithinRoot(baseTempDir, sketchId);
    return {
      baseTempDir,
      sketchDir,
      sketchFile: resolvePathWithinRoot(sketchDir, `${sketchId}.ino`),
      buildPath: options?.buildPath ?? resolvePathWithinRoot(baseTempDir, `${sketchId}-build`),
    };
  }

  /** The findings that keep a sketch from being compiled at all; `undefined` when it may be built. */
  private rejectSketch(code: string, sourceProject: SourceProject): CompileOutcome | undefined {
    // An include must not make the preprocessor read and echo a file outside
    // the project. In the local profile arduino-cli runs in the backend; in the
    // compile sandbox this stays as an additional layer (plan 4.10).
    const unsafeIncludes = findUnsafeIncludes(sourceProject);
    if (unsafeIncludes.length > 0) {
      return failedOutcome(
        unsafeIncludes.map(({ file, line, message }) => `${file}:${line}: error: ${message}`).join("\n"),
        unsafeIncludes.map(({ file, line, message }) => ({ file, line, column: 1, type: "error" as const, message })),
      );
    }

    const validation = this.validateSketchEntrypoints(code);
    return validation.valid ? undefined : failedOutcome(validation.errorMessage);
  }

  /** Answers from the instant or HEX cache when an entry exists under the current identity, else compiles. */
  private async buildSketch(job: CompileJob, workspace: CompileWorkspace): Promise<CompileOutcome> {
    const { fqbn, board, identity } = await this.identityOf(job.sketchHash, job.options);

    const cached = await this.lookupCachedBuild(job.sketchHash, job.hexCacheDir, job.startedAt, identity);
    if (cached) {
      return {
        success: true,
        output: cached.output,
        stderr: undefined,
        errors: [],
        binary: cached.binary,
        ...(cached.artifact ? { artifact: cached.artifact } : {}),
        arduinoCliStatus: "success",
      };
    }

    const lineOffset = await this.writeSketchFiles(job, workspace);
    const cliResult = await this.toolchain.compile(
      workspace.sketchFile,
      this.cliConfigOf(fqbn, workspace.buildPath, job.options),
      this.processExecutor,
    );
    const settled = await this.settleCliResult(cliResult, { sketchHash: job.sketchHash, hexCacheDir: job.hexCacheDir, lineOffset, board, identity });

    return {
      success: cliResult.success,
      output: settled.cliOutput,
      stderr: settled.cliErrors || undefined,
      errors: settled.parsedErrors,
      binary: cliResult.binary,
      ...(settled.artifact ? { artifact: settled.artifact } : {}),
      arduinoCliStatus: cliResult.success ? "success" : "error",
    };
  }

  /** Creates the directories and writes the sketch with its headers; returns the line offset of the sketch. */
  private async writeSketchFiles({ code, headers, options }: CompileJob, workspace: CompileWorkspace): Promise<number> {
    await mkdir(workspace.sketchDir, { recursive: true });
    await mkdir(workspace.buildPath, { recursive: true }).catch(() => {});
    if (options?.buildCachePath) {
      await mkdir(options.buildCachePath, { recursive: true }).catch(() => {});
    }

    const { processedCode, lineOffset } = await processHeaderIncludes(
      code,
      headers,
      workspace.sketchDir,
      options?.entryFile,
    );
    await writeFile(workspace.sketchFile, processedCode);
    return lineOffset;
  }

  private cliConfigOf(fqbn: string, buildPath: string, options?: CompileRequestOptions): CLICompileConfig {
    const libraries = options?.libraries ?? [];
    return {
      fqbn,
      buildPath,
      buildCachePath: options?.buildCachePath || this.defaultBuildCachePath,
      ...(libraries.length > 0 ? { libraryDirs: libraries.map((library) => library.dir) } : {}),
    };
  }

  /** Turns the CLI result into output, errors and, on success, the cached build with its artifact. */
  private async settleCliResult(
    cliResult: CLICompileResult,
    context: { sketchHash: string; hexCacheDir: string; lineOffset: number; board?: BoardId; identity: BuildIdentity },
  ): Promise<{ cliOutput: string; cliErrors: string; parsedErrors: CompilationError[]; artifact?: SimulationArtifact }> {
    if (!cliResult.success) {
      return this.handleCompilationError(cliResult.errors || "Compilation failed", context.lineOffset, cliResult);
    }
    const { board, identity } = context;
    const artifact = board && cliResult.binary ? buildArtifact({ board, hex: cliResult.binary, elf: cliResult.elf, identity }) : undefined;
    const successResult = await this.handleCompilationSuccess(context.sketchHash, context.hexCacheDir, cliResult, { identity, ...(artifact ? { artifact } : {}) });
    return { ...successResult, ...(artifact ? { artifact } : {}) };
  }

  /**
   * The id of everything in a build identity that does not come from the request: toolchain, installed
   * libraries, build options and artifact format. A cache in front of the compiler adds it to its keys,
   * so it serves an entry only under the identity the compiler itself would check.
   */
  async buildEnvironmentId(): Promise<string> {
    return buildIdOf(createBuildIdentity({ sketchHash: "", fqbn: "", toolchain: await readToolchainInfo(), buildOptions: FIXED_BUILD_FLAGS }));
  }

  /** The board and the identity of this build (plan E15): what a cache entry must have been built under. */
  private async identityOf(sketchHash: string, options?: CompileRequestOptions): Promise<{ fqbn: string; board?: BoardId; identity: BuildIdentity }> {
    const fqbn = options?.fqbn || this.defaultFqbn;
    const libraries = options?.libraries ?? [];
    const identity = createBuildIdentity({
      sketchHash,
      fqbn,
      toolchain: await readToolchainInfo(),
      // The resolved packages with their checksums; their directories are no part of the build.
      requestedLibraries: libraries.map(libraryIdentity),
      buildOptions: libraries.length > 0 ? [...FIXED_BUILD_FLAGS, SKETCH_FILE_MACRO_PROPERTY] : FIXED_BUILD_FLAGS,
    });
    return { fqbn, board: options?.board ?? findBoardByFqbn(fqbn)?.id, identity };
  }

  /**
   * Checks both instant and hex caches. An entry is used only when the output
   * sidecar (.output.txt) exists too, so the full "Sketch uses X bytes … Board:
   * Arduino UNO" message is returned, and when its artifact sidecar was written
   * under the current identity: an older entry (no sidecar) or one built under
   * another toolchain, library set or build option is built again, which also
   * rewrites its sidecars.
   */
  private async lookupCachedBuild(
    sketchHash: string,
    hexCacheDir: string,
    compileStartedAt: bigint,
    identity: BuildIdentity,
  ): Promise<{ output: string; binary: Buffer; artifact?: SimulationArtifact } | undefined> {
    const hit = await checkCacheHits(sketchHash, { binaryStorageDir: this.defaultBinaryStorageDir, hexCacheDir }, compileStartedAt);
    if (!hit.cached || !hit.binary || hit.cachedOutput === null) return undefined;
    const record = await readBuildRecord(hit.cacheType === "instant" ? this.defaultBinaryStorageDir : hexCacheDir, sketchHash, identity);
    if (!record) return undefined;
    return { output: hit.cachedOutput, binary: hit.binary, ...(record.artifact ? { artifact: record.artifact } : {}) };
  }

  /**
   * Handles successful compilation: writes caches and formats output.
   */
  private async handleCompilationSuccess(
    sketchHash: string,
    hexCacheDir: string,
    cliResult: {
      success: boolean;
      output: string;
      errors?: string;
      parsedErrors?: CompilationError[];
      binary?: Buffer;
    },
    buildRecord?: BuildRecord,
  ): Promise<{ cliOutput: string; cliErrors: string; parsedErrors: CompilationError[] }> {
    const cliOutput = cliResult.output || "";
    let cliErrors = cliResult.errors || "";
    const parsedErrors = cliResult.parsedErrors || [];

    if (cliResult.binary) {
      // Write to both instant cache and persistent hex cache
      await writeHexToCache(sketchHash, hexCacheDir, cliResult.binary).catch((error) => {
        this.logger.debug(
          `[CompileCache] failed to write HEX cache: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
      await writeBinaryToStorage(sketchHash, cliResult.binary, this.defaultBinaryStorageDir).catch((error) => {
        this.logger.debug(
          `[CompileCache] failed to write binary storage cache: ${error instanceof Error ? error.message : String(error)}`,
        );
      });
      // Store the formatted output alongside both cache locations so cache hits
      // can reproduce the full compiler output (sketch size, RAM usage, etc.)
      if (cliOutput) {
        await writeOutputToCache(hexCacheDir, sketchHash, cliOutput).catch(() => undefined);
        await writeOutputToCache(this.defaultBinaryStorageDir, sketchHash, cliOutput).catch(() => undefined);
      }
      if (buildRecord) {
        for (const dir of [hexCacheDir, this.defaultBinaryStorageDir]) {
          await writeBuildRecord(dir, sketchHash, buildRecord).catch((error) => {
            this.logger.debug(`[CompileCache] failed to write artifact sidecar: ${error instanceof Error ? error.message : String(error)}`);
          });
        }
      }
      await runHexCacheCleanupThrottled(hexCacheDir);
      await runHexCacheCleanupThrottled(this.defaultBinaryStorageDir);
    }

    return { cliOutput, cliErrors, parsedErrors };
  }

  /**
   * Handles compilation errors: cleans error messages and parses them into structured errors.
   */
  private handleCompilationError(
    cliErrors: string,
    lineOffset: number,
    cliResult: {
      success: boolean;
      output: string;
      errors?: string;
      parsedErrors?: CompilationError[];
      binary?: Buffer;
    },
  ): { cliOutput: string; cliErrors: string; parsedErrors: CompilationError[] } {
    const cliOutput = cliResult.output || "";
    let cleanedErrors = cliErrors;
    const parsedErrors = cliResult.parsedErrors || [];

    // Correct stderr text for offset so UI shows original line numbers
    if (lineOffset > 0 && cleanedErrors) {
      cleanedErrors = cleanedErrors.replaceAll(/sketch\.ino:(\d+):/g, (_m, n) => {
        const corrected = Math.max(1, Number.parseInt(n, 10) - lineOffset);
        return `sketch.ino:${corrected}:`;
      });
    }

    return { cliOutput, cliErrors: cleanedErrors, parsedErrors };
  }

  /** Remove sketch-specific temporary directories created during compilation. */
  private async _cleanupSketchDirs(
    sketchDir: string,
    baseTempDir: string,
    tempRoot?: string,
  ): Promise<void> {
    await cleanupSketchDirs(sketchDir, baseTempDir, tempRoot);
  }
}

// singleton instance removed, not used anywhere
