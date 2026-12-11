/**
 * CompilerWithFallback — Adapter that routes compile work to the worker pool
 * (production) or to the in-process ArduinoCompiler (development).
 *
 * NOTE: This is NOT the worker pool itself. The pool lives in
 *       `compilation-worker-pool.ts`. This class is the adapter that picks
 *       a backend at runtime and exposes a `compile()` method that matches
 *       ArduinoCompiler for drop-in compatibility.
 *
 * Mode selection:
 *   • production (server runs in docker)      → CompilationWorkerPool
 *   • development (tsx, worker @shared/* fail) → direct ArduinoCompiler fallback
 *
 * Renamed from `PooledCompiler` — the old name suggested this class WAS the
 * pool, which was misleading.
 */

import { CompilationWorkerPool, CompileAbortedError, CompileCapacityError, getCompilationPool } from "./compilation-worker-pool";
import { ArduinoCompiler } from "./arduino-compiler";
import type { CompileRequestOptions } from "./arduino-compiler";
import type { CompilationResult } from "@shared/compilation-result";
import type { CompileRequestPayload } from "@shared/worker-protocol";
import { config } from "../config";
import { compileMetricsTracker } from "./server-metrics";

export class CompilerWithFallback {
  readonly tracksCompileMetrics = true;
  private readonly pool: CompilationWorkerPool | null;
  private readonly directCompiler: ArduinoCompiler;
  private readonly usePool: boolean;

  constructor(pool?: CompilationWorkerPool) {
    // Always initialize direct compiler as fallback
    this.directCompiler = new ArduinoCompiler();
    
    // Try to use worker pool in production if available
    this.usePool = config.serverMode === "docker";
    
    if (this.usePool && pool) {
      this.pool = pool;
    } else if (this.usePool) {
      try {
        this.pool = getCompilationPool();
      } catch {
        // Worker pool unavailable (e.g., worker files not found) - fall back to direct compiler
        // This is expected in development mode and is handled gracefully
        this.pool = null;
      }
    } else {
      // Development mode: use direct compiler (worker threads don't work with tsx/@shared/*)
      this.pool = null;
    }
  }

  /** The build environment both paths compile under (the workers query the same toolchain). */
  buildEnvironmentId(): Promise<string> {
    return this.directCompiler.buildEnvironmentId();
  }

  /**
   * Compile code through the worker pool (production) or directly (development)
   * 
   * Signature matches ArduinoCompiler.compile() for drop-in compatibility
   */
  async compile(
    code: string,
    headers?: Array<{ name: string; content: string }>,
    tempRoot?: string,
    options?: CompileRequestOptions,
    signal?: AbortSignal,
  ): Promise<CompilationResult> {
    if (this.usePool && this.pool) {
      try {
        const task: CompileRequestPayload = { code, headers, tempRoot, ...options };
        return await this.pool.compile(task, signal);
      } catch (error) {
        if (this.isPoolFailureFinal(error)) throw error;
        // The workers are unavailable: the direct compiler is the expected fallback.
        if (!this.directCompiler) {
          throw new Error("Neither pool nor direct compiler available");
        }
        return await this.compileDirectWithMetrics(code, headers, tempRoot, options, error);
      }
    } else {
      // Fall back to direct compiler (always available)
      if (!this.directCompiler) {
        throw new Error("Neither pool nor direct compiler available");
      }
      return await this.compileDirectWithMetrics(code, headers, tempRoot, options);
    }
  }

  /**
   * Whether a pool error is the compile's own answer rather than a reason to compile on the main thread.
   * A full pool is backpressure: a main-thread compile would add a second budget on top of the busy
   * workers. A failing compile in a working pool would bypass the worker isolation if it ran again.
   */
  private isPoolFailureFinal(error: unknown): boolean {
    return error instanceof CompileCapacityError || error instanceof CompileAbortedError || Boolean(this.pool?.isOperational());
  }

  private async compileDirectWithMetrics(
    code: string,
    headers?: Array<{ name: string; content: string }>,
    tempRoot?: string,
    options?: CompileRequestOptions,
    poolError?: unknown,
  ): Promise<CompilationResult> {
    const compileStartTime = Date.now();

    try {
      const result = await this.directCompiler.compile(code, headers, tempRoot, options);
      compileMetricsTracker.recordCompileComplete(
        compileStartTime,
        0,
        result.success,
        !result.success && `${result.stderr ?? ""} ${result.errors.map((err) => err.message).join(" ")}`.toLowerCase().includes("timeout"),
      );
      return result;
    } catch (error) {
      const message = `${poolError instanceof Error ? poolError.message : ""} ${error instanceof Error ? error.message : String(error)}`;
      compileMetricsTracker.recordCompileComplete(compileStartTime, 0, false, message.toLowerCase().includes("timeout"));
      throw error;
    }
  }

  /**
   * Check if worker pool is operational
   */
  isOperational(): boolean {
    return this.usePool && this.pool !== null;
  }

  /**
   * Get current pool statistics (production only)
   */
  getStats() {
    if (this.pool) {
      return this.pool.getStats();
    }
    return {
      activeWorkers: 0,
      totalTasks: 0,
      completedTasks: 0,
      failedTasks: 0,
      avgCompileTimeMs: 0,
      queuedTasks: 0,
    };
  }

  /**
   * Gracefully shutdown the pool (production only)
   */
  async shutdown(): Promise<void> {
    if (this.pool) {
      await this.pool.shutdown();
    }
  }
}

/**
 * Singleton instance for application-wide use
 */
let compilerInstance: CompilerWithFallback | null = null;

export function getCompilerWithFallback(): CompilerWithFallback {
  compilerInstance ??= new CompilerWithFallback();
  return compilerInstance;
}

// setCompilerWithFallback removed; not needed
