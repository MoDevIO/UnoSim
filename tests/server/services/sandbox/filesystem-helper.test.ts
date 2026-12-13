import { describe, it, expect, vi, beforeEach } from "vitest";
import { Logger } from "../../../../shared/logger";
import { FilesystemHelper } from "../../../../server/services/sandbox/filesystem-helper";

// Use vi.hoisted so mock references are accessible before hoisted vi.mock runs
const { existsSyncMock, renameSyncMock, rmMock } = vi.hoisted(() => ({
  existsSyncMock: vi.fn(),
  renameSyncMock: vi.fn(),
  rmMock: vi.fn(),
}));

vi.mock("node:fs", () => ({
  existsSync: existsSyncMock,
  renameSync: renameSyncMock,
  default: {
    existsSync: existsSyncMock,
    renameSync: renameSyncMock,
  },
}));

vi.mock("node:fs/promises", () => ({
  rm: rmMock,
  default: { rm: rmMock },
}));

import { existsSync, renameSync } from "node:fs";

const mockExistsSync = vi.mocked(existsSync);
const mockRenameSync = vi.mocked(renameSync);

function makeState(overrides: Partial<Parameters<FilesystemHelper["markTempDirForCleanup"]>[0]> = {}) {
  return {
    currentSketchDir: "/tmp/sketch",
    isCompiling: false,
    pendingCleanup: false,
    currentRegistryFile: null,
    ...overrides,
  };
}

function makeHelper() {
  const fileBuilder = {
    clearCreatedSketchDir: vi.fn(),
  } as any;
  const localCompiler = {
    isBusy: false,
  } as any;
  return new FilesystemHelper(fileBuilder, localCompiler);
}

describe("FilesystemHelper", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("markRegistryForCleanup", () => {
    it("renames registry file from .pending.json to .cleanup.json", () => {
      const helper = makeHelper();
      const state = makeState({ currentRegistryFile: "/tmp/registry.pending.json" });
      mockExistsSync.mockReturnValue(true);
      mockRenameSync.mockImplementation(() => undefined);

      helper.markRegistryForCleanup(state);

      expect(mockRenameSync).toHaveBeenCalledWith(
        "/tmp/registry.pending.json",
        "/tmp/registry.cleanup.json",
      );
      expect(state.currentRegistryFile).toBeNull();
    });

    it("logs warning when renameSync fails (covers catch block lines 55-62)", () => {
      const helper = makeHelper();
      const state = makeState({ currentRegistryFile: "/tmp/registry.pending.json" });
      mockExistsSync.mockReturnValue(true);
      mockRenameSync.mockImplementation(() => {
        throw new Error("rename failed");
      });

      // Should not throw
      expect(() => helper.markRegistryForCleanup(state)).not.toThrow();
    });

    it("does nothing when currentRegistryFile is null", () => {
      const helper = makeHelper();
      const state = makeState({ currentRegistryFile: null });

      helper.markRegistryForCleanup(state);

      expect(mockRenameSync).not.toHaveBeenCalled();
    });

    it("does nothing when registry file does not exist", () => {
      const helper = makeHelper();
      const state = makeState({ currentRegistryFile: "/tmp/missing.pending.json" });
      mockExistsSync.mockReturnValue(false);

      helper.markRegistryForCleanup(state);

      expect(mockRenameSync).not.toHaveBeenCalled();
    });
  });

  describe("releaseDir", () => {
    it("renames the directory for the temp sweep", () => {
      const helper = makeHelper();
      mockRenameSync.mockImplementation(() => undefined);

      helper.releaseDir("/tmp/sketch");

      expect(mockRenameSync).toHaveBeenCalledWith("/tmp/sketch", "/tmp/sketch.cleanup");
      expect(rmMock).not.toHaveBeenCalled();
    });

    it("removes the directory in the background when the rename fails, without waiting for it", () => {
      const helper = makeHelper();
      mockRenameSync.mockImplementation(() => {
        throw new Error("rename failed");
      });
      rmMock.mockReturnValue(new Promise(() => {}));

      expect(helper.releaseDir("/tmp/sketch")).toBeUndefined();

      expect(rmMock).toHaveBeenCalledWith(
        "/tmp/sketch",
        expect.objectContaining({ recursive: true, force: true, maxRetries: 5, retryDelay: 100 }),
      );
    });

    it("logs a warning with both reasons when the background removal fails too", async () => {
      const helper = makeHelper();
      const warn = vi.spyOn(Logger.prototype, "warn").mockImplementation(() => {});
      mockRenameSync.mockImplementation(() => {
        throw new Error("rename failed");
      });
      rmMock.mockRejectedValue(new Error("rm failed"));

      helper.releaseDir("/tmp/sketch");

      await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.stringContaining("rename failed; remove failed: rm failed")));
      warn.mockRestore();
    });
  });

  describe("markTempDirForCleanup", () => {
    it("does nothing when currentSketchDir is null", () => {
      const helper = makeHelper();
      const state = makeState({ currentSketchDir: null });

      helper.markTempDirForCleanup(state);

      expect(mockRenameSync).not.toHaveBeenCalled();
    });

    it("defers cleanup when compilation is in progress", () => {
      const helper = makeHelper();
      const state = makeState({ isCompiling: true });

      helper.markTempDirForCleanup(state);

      expect(state.pendingCleanup).toBe(true);
      expect(mockRenameSync).not.toHaveBeenCalled();
    });

    it("clears tracking when dir does not exist", () => {
      const helper = makeHelper();
      const state = makeState();
      mockExistsSync.mockReturnValue(false);

      helper.markTempDirForCleanup(state);

      expect(state.currentSketchDir).toBeNull();
    });

    it("releases the directory and clears the tracking, also when the rename fails", () => {
      const helper = makeHelper();
      const state = makeState();
      mockExistsSync.mockReturnValue(true);
      mockRenameSync.mockImplementation(() => {
        throw new Error("fail");
      });
      rmMock.mockResolvedValue(undefined);

      helper.markTempDirForCleanup(state);

      expect(rmMock).toHaveBeenCalledWith("/tmp/sketch", expect.objectContaining({ recursive: true }));
      expect(state.currentSketchDir).toBeNull();
      expect(state.pendingCleanup).toBe(false);
    });
  });
});
