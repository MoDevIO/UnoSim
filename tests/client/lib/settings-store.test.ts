import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  DEBUG_MODE_SETTING,
  readSetting,
  subscribeSetting,
  TOAST_DURATION_SETTING,
  useSetting,
  WORKSPACE_COLUMNS_SETTING,
  writeSetting,
} from "@/lib/settings-store";

describe("settings store", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.restoreAllMocks();
    // A write that succeeds hands reading back to storage after the blocked write of the test below.
    writeSetting(TOAST_DURATION_SETTING, undefined);
    localStorage.clear();
  });

  it("returns the default while nothing is stored", () => {
    expect(readSetting(DEBUG_MODE_SETTING)).toBe(false);
    expect(readSetting(TOAST_DURATION_SETTING)).toBeUndefined();
    expect(readSetting(WORKSPACE_COLUMNS_SETTING)).toEqual({ code: true, simulation: true, tutor: false });
  });

  it("writes in the stored format of earlier versions and reads it back", () => {
    writeSetting(DEBUG_MODE_SETTING, true);
    writeSetting(TOAST_DURATION_SETTING, Infinity);

    expect(localStorage.getItem("unoDebugMode")).toBe("1");
    expect(localStorage.getItem("unoToastDuration")).toBe("infinite");
    expect(readSetting(DEBUG_MODE_SETTING)).toBe(true);
    expect(readSetting(TOAST_DURATION_SETTING)).toBe(Infinity);

    writeSetting(TOAST_DURATION_SETTING, undefined);
    expect(localStorage.getItem("unoToastDuration")).toBeNull();
  });

  it("keeps the same object while the stored value is unchanged", () => {
    writeSetting(WORKSPACE_COLUMNS_SETTING, { code: true, simulation: false, tutor: true });

    expect(readSetting(WORKSPACE_COLUMNS_SETTING)).toBe(readSetting(WORKSPACE_COLUMNS_SETTING));
  });

  it("notifies subscribers on every write until they unsubscribe", () => {
    const seen: boolean[] = [];
    const unsubscribe = subscribeSetting(DEBUG_MODE_SETTING, (value) => seen.push(value));

    writeSetting(DEBUG_MODE_SETTING, true);
    writeSetting(DEBUG_MODE_SETTING, false);
    unsubscribe();
    writeSetting(DEBUG_MODE_SETTING, true);

    expect(seen).toEqual([true, false]);
  });

  it("re-renders a component when another tab changes the setting", () => {
    const { result } = renderHook(() => useSetting(DEBUG_MODE_SETTING));
    expect(result.current).toBe(false);

    act(() => {
      localStorage.setItem("unoDebugMode", "1");
      globalThis.dispatchEvent(new StorageEvent("storage", { key: "unoDebugMode" }));
    });

    expect(result.current).toBe(true);
  });

  it("ignores storage events of other keys", () => {
    const listener = vi.fn();
    const unsubscribe = subscribeSetting(DEBUG_MODE_SETTING, listener);

    globalThis.dispatchEvent(new StorageEvent("storage", { key: "unoBoardColor" }));

    expect(listener).not.toHaveBeenCalled();
    unsubscribe();
  });

  it("keeps a written value in memory when localStorage throws", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const listener = vi.fn();
    const unsubscribe = subscribeSetting(TOAST_DURATION_SETTING, listener);

    expect(() => writeSetting(TOAST_DURATION_SETTING, 2500)).not.toThrow();

    expect(readSetting(TOAST_DURATION_SETTING)).toBe(2500);
    expect(listener).toHaveBeenCalledWith(2500);
    unsubscribe();
  });
});
