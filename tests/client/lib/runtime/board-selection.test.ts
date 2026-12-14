import { describe, expect, it, vi } from "vitest";
import {
  BOARD_PREFERENCE_KEY, BOARD_PREFERENCE_SETTING, isSelectableBoard, selectBoard, storeBoardPreference,
} from "../../../../client/src/lib/runtime/board-selection";
import { readSetting, subscribeSetting } from "@/lib/settings-store";

const config = {
  defaultBoard: "uno" as const,
  boards: [
    { id: "uno" as const, displayName: "Arduino UNO", status: "available" as const, runtimes: ["browser" as const] },
    { id: "nano" as const, displayName: "Arduino Nano", status: "preview" as const, runtimes: ["browser" as const] },
    { id: "mega2560" as const, displayName: "Arduino Mega 2560", status: "planned" as const, runtimes: ["browser" as const] },
  ],
};

describe("board selection (plan P4.5)", () => {
  it("selects the stored board if the server offers it and it is selectable", () => {
    expect(selectBoard(config, "nano")?.id).toBe("nano");
  });

  it("falls back to the server's default for nothing stored, an unknown board or a planned one", () => {
    expect(selectBoard(config, undefined)?.id).toBe("uno");
    expect(selectBoard(config, "attiny85")?.id).toBe("uno");
    expect(selectBoard(config, "mega2560")?.id).toBe("uno");
  });

  it("takes the first board when the default is not in the list", () => {
    expect(selectBoard({ ...config, defaultBoard: "attiny85" }, undefined)?.id).toBe("uno");
  });

  it("calls planned boards not selectable and preview and available ones selectable", () => {
    expect(config.boards.map(isSelectableBoard)).toEqual([true, true, false]);
  });

  it("reads a stored board and ignores an unknown value", () => {
    localStorage.setItem(BOARD_PREFERENCE_KEY, "nano");
    expect(readSetting(BOARD_PREFERENCE_SETTING)).toBe("nano");
    localStorage.setItem(BOARD_PREFERENCE_KEY, "esp32");
    expect(readSetting(BOARD_PREFERENCE_SETTING)).toBeUndefined();
    localStorage.removeItem(BOARD_PREFERENCE_KEY);
  });

  it("stores the choice, clears it, tells subscribers, and survives blocked storage", () => {
    const heard: unknown[] = [];
    const unsubscribe = subscribeSetting(BOARD_PREFERENCE_SETTING, (value) => heard.push(value));
    try {
      storeBoardPreference("nano");
      expect(localStorage.getItem(BOARD_PREFERENCE_KEY)).toBe("nano");
      storeBoardPreference(undefined);
      expect(localStorage.getItem(BOARD_PREFERENCE_KEY)).toBeNull();
      vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("blocked"); });
      expect(() => storeBoardPreference("uno")).not.toThrow();
    } finally {
      unsubscribe();
      vi.restoreAllMocks();
      // The blocked write left "uno" in the store's memory; a write that succeeds hands reading back to storage.
      storeBoardPreference(undefined);
    }

    expect(heard).toEqual(["nano", undefined, "uno"]);
  });
});
