/**
 * FilesystemHelper: Manages temporary directory operations, cleanup, and path utilities
 * Extracted from Etappe C: Filesystem & Path Operations refactoring
 */

import { existsSync, renameSync } from "node:fs";
import { rm } from "node:fs/promises";
import { Logger } from "@shared/logger";
import type { SketchFileBuilder } from "../sketch-file-builder";
import type { LocalCompiler } from "../local-compiler";

interface FilesystemHelperState {
  currentSketchDir: string | null;
  isCompiling: boolean;
  pendingCleanup: boolean;
  currentRegistryFile: string | null;
}

export class FilesystemHelper {
  private readonly logger = new Logger("FilesystemHelper");

  constructor(
    private readonly fileBuilder: SketchFileBuilder,
    private readonly localCompiler: LocalCompiler,
  ) {}

  /**
   * Check if compilation is currently in progress (blocks cleanup)
   */
  isCompilationInProgress(state: FilesystemHelperState): boolean {
    return state.isCompiling || this.localCompiler.isBusy;
  }

  /**
   * Check if a directory exists and is ready for cleanup
   */
  canCleanup(dir: string): boolean {
    return !!dir && existsSync(dir);
  }

  /**
   * Clear temporary directory from tracking after successful cleanup
   */
  clearTempDirTracking(state: FilesystemHelperState, dir: string): void {
    this.fileBuilder.clearCreatedSketchDir(dir);
    state.currentSketchDir = null;
    state.pendingCleanup = false;
  }

  /**
   * Mark a registry file for delayed cleanup
   */
  markRegistryForCleanup(state: FilesystemHelperState): void {
    if (state.currentRegistryFile && existsSync(state.currentRegistryFile)) {
      try {
        // Rename .pending.json to .cleanup.json
        const cleanupFile = state.currentRegistryFile.replaceAll(".pending.json", ".cleanup.json");
        renameSync(state.currentRegistryFile, cleanupFile);
        this.logger.debug(`Marked registry for cleanup: ${cleanupFile}`);
        state.currentRegistryFile = null;
      } catch (err) {
        this.logger.warn(
          `Failed to mark registry for cleanup: ${err instanceof Error ? err.message : String(err)}`,
        );
      }
    }
  }

  /**
   * Hands a run's directory to the temp sweep: renames it to `<dir>.cleanup` (one quick call). When the
   * rename fails, the directory is removed in the background, so the event loop never waits for retries;
   * anything that stays behind, the sweep removes once it is older than the longest run.
   */
  releaseDir(dir: string): void {
    try {
      const cleanupDir = dir + ".cleanup";
      renameSync(dir, cleanupDir);
      this.logger.debug(`Marked temp directory for cleanup: ${cleanupDir}`);
    } catch (renameError) {
      const reason = renameError instanceof Error ? renameError.message : String(renameError);
      rm(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }).then(
        () => this.logger.debug(`Removed temp directory directly: ${dir}`),
        (removeError: unknown) => this.logger.warn(
          `Failed to mark temp directory for cleanup: ${reason}; remove failed: ${removeError instanceof Error ? removeError.message : String(removeError)}`,
        ),
      );
    }
  }

  /**
   * Attempts to remove the current sketch directory. If compilation is still
   * in progress, defers cleanup; the compile finisher will retry later.
   *
   * Defensive guard against race conditions where the linker writes the
   * executable while cleanup tries to delete the temp directory.
   */
  markTempDirForCleanup(state: FilesystemHelperState): void {
    if (!state.currentSketchDir) return;

    // Defer if compile is still running
    if (this.isCompilationInProgress(state)) {
      this.logger.debug("cleanup deferred until compile finishes");
      state.pendingCleanup = true;
      return;
    }

    const dir = state.currentSketchDir;
    if (!this.canCleanup(dir)) {
      this.clearTempDirTracking(state, dir);
      return;
    }

    this.releaseDir(dir);
    this.clearTempDirTracking(state, dir);
  }
}
