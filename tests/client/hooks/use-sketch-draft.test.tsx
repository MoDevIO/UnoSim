import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { useFileSystem } from "@/hooks/use-file-system";
import { SKETCH_DRAFT_SAVE_DELAY_MS, useSketchDraft } from "@/hooks/use-sketch-draft";
import { loadSketchDraft, saveSketchDraft } from "@/lib/sketch-draft";
import type { ToastFn } from "@/hooks/use-toast";

const defaultSketch = {
  id: "default",
  name: "default.ino",
  content: "void setup() { defaultSketch(); }\nvoid loop() {}",
  createdAt: new Date("2024-01-01T00:00:00.000Z"),
  updatedAt: new Date("2024-01-01T00:00:00.000Z"),
};
const draftCode = "void setup() { mine(); }\nvoid loop() {}";

function setup() {
  const dismiss = vi.fn();
  const toast = vi.fn(() => ({ id: "1", dismiss, update: vi.fn() })) as unknown as ToastFn & ReturnType<typeof vi.fn>;
  const hook = renderHook(() => {
    const fs = useFileSystem({ sketches: undefined });
    const draft = useSketchDraft({
      tabs: fs.tabs, setTabs: fs.setTabs, activeTabId: fs.activeTabId, setActiveTabId: fs.setActiveTabId,
      code: fs.code, setCode: fs.setCode, setIsModified: fs.setIsModified, hasOnlyDefaultSketch: fs.hasOnlyDefaultSketch,
      draftRestoredRef: fs.draftRestoredRef, resetToDefaultSketch: fs.resetToDefaultSketch, toast,
    });
    return { fs, draft };
  });
  return { ...hook, toast, dismiss };
}

describe("useSketchDraft", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });
  afterEach(() => vi.useRealTimers());

  it("restores the draft before the start sketch and offers Discard", () => {
    saveSketchDraft({ files: [{ name: "mine.ino", content: draftCode }, { name: "a.h", content: "// a" }], activeIndex: 0 });
    const { result, toast } = setup();
    act(() => result.current.fs.initializeDefaultSketch([defaultSketch]));

    expect(result.current.fs.code).toBe(draftCode);
    expect(result.current.fs.tabs.map((tab) => tab.name)).toEqual(["mine.ino", "a.h"]);
    expect(toast).toHaveBeenCalledTimes(1);
    const call = (toast.mock.calls as unknown as Array<[{ title: string; action: { label: string; onClick: () => void } }]>)[0]![0];
    expect(call.title).toBe("Draft restored");
    expect(call.action.label).toBe("Discard");

    act(() => call.action.onClick());
    expect(result.current.fs.code).toBe(defaultSketch.content);
    expect(result.current.fs.tabs.map((tab) => tab.name)).toEqual(["default.ino"]);
    expect(loadSketchDraft()).toBeNull();
    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS + 1); });
    expect(loadSketchDraft()).toBeNull();
  });

  it("shows the start sketch and stores nothing when there is no draft", () => {
    const { result, toast } = setup();
    act(() => result.current.fs.initializeDefaultSketch([defaultSketch]));
    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS + 1); });
    expect(result.current.fs.code).toBe(defaultSketch.content);
    expect(toast).not.toHaveBeenCalled();
    expect(loadSketchDraft()).toBeNull();
  });

  it("saves changed code after the delay, and drops the draft once the start sketch is back", () => {
    const { result } = setup();
    act(() => result.current.fs.initializeDefaultSketch([defaultSketch]));
    act(() => result.current.fs.setCode(draftCode));
    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS - 1); });
    expect(loadSketchDraft()).toBeNull();
    act(() => { vi.advanceTimersByTime(2); });
    expect(loadSketchDraft()).toEqual({ files: [{ name: "default.ino", path: "default.ino", content: draftCode }], activeIndex: 0 });

    act(() => result.current.fs.setCode(defaultSketch.content));
    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS + 1); });
    expect(loadSketchDraft()).toBeNull();
  });

  it("lets a project loaded from outside win over the restored draft", () => {
    saveSketchDraft({ files: [{ name: "mine.ino", content: draftCode }, { name: "a.h", content: "// a" }], activeIndex: 0 });
    const { result, dismiss } = setup();
    act(() => result.current.fs.initializeDefaultSketch([defaultSketch]));

    const external = "void setup() { external(); }\nvoid loop() {}";
    act(() => {
      result.current.draft.dropRestoredDraft();
      result.current.fs.setCode(external);
    });
    expect(dismiss).toHaveBeenCalled();
    expect(result.current.fs.code).toBe(external);
    expect(result.current.fs.tabs.map((tab) => tab.name)).toEqual(["default.ino"]);

    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS + 1); });
    expect(loadSketchDraft()?.files).toEqual([{ name: "default.ino", path: "default.ino", content: external }]);
  });

  it("keeps a stored draft while the start sketch is still loading", () => {
    saveSketchDraft({ files: [{ name: "mine.ino", content: draftCode }], activeIndex: 0 });
    setup();
    act(() => { vi.advanceTimersByTime(SKETCH_DRAFT_SAVE_DELAY_MS + 1); });
    expect(loadSketchDraft()?.files[0]?.content).toBe(draftCode);
  });
});
