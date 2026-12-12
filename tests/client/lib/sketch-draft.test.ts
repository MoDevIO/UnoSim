import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearSketchDraft, loadSketchDraft, saveSketchDraft, SKETCH_DRAFT_KEY, SKETCH_DRAFT_MAX_CHARS, SKETCH_DRAFT_VERSION,
} from "@/lib/sketch-draft";

const draft = {
  files: [
    { name: "main.ino", path: "main.ino", content: "void setup() {}\nvoid loop() {}" },
    { name: "helper.h", content: "#pragma once" },
  ],
  activeIndex: 1,
};

describe("sketch draft", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("round-trips files and the active file", () => {
    expect(saveSketchDraft(draft)).toBe("saved");
    expect(loadSketchDraft()).toEqual(draft);
  });

  it("returns null when nothing is stored", () => {
    expect(loadSketchDraft()).toBeNull();
  });

  it("clears the draft", () => {
    saveSketchDraft(draft);
    clearSketchDraft();
    expect(loadSketchDraft()).toBeNull();
  });

  it("does not store a draft above the size cap and drops the older one", () => {
    saveSketchDraft(draft);
    const big = { files: [{ name: "main.ino", content: "x".repeat(SKETCH_DRAFT_MAX_CHARS) }], activeIndex: 0 };
    expect(saveSketchDraft(big)).toBe("too-large");
    expect(loadSketchDraft()).toBeNull();
  });

  it("ignores corrupt JSON", () => {
    sessionStorage.setItem(SKETCH_DRAFT_KEY, "{not json");
    expect(loadSketchDraft()).toBeNull();
  });

  it("ignores a stored value of the wrong shape", () => {
    sessionStorage.setItem(SKETCH_DRAFT_KEY, JSON.stringify({ version: SKETCH_DRAFT_VERSION, files: [{ name: 3 }], activeIndex: 0 }));
    expect(loadSketchDraft()).toBeNull();
  });

  it("ignores another version", () => {
    sessionStorage.setItem(SKETCH_DRAFT_KEY, JSON.stringify({ version: SKETCH_DRAFT_VERSION + 1, files: draft.files, activeIndex: 0 }));
    expect(loadSketchDraft()).toBeNull();
  });

  it("ignores a draft without files", () => {
    sessionStorage.setItem(SKETCH_DRAFT_KEY, JSON.stringify({ version: SKETCH_DRAFT_VERSION, files: [], activeIndex: 0 }));
    expect(loadSketchDraft()).toBeNull();
  });

  it("falls back to the first file for an active index out of range", () => {
    sessionStorage.setItem(SKETCH_DRAFT_KEY, JSON.stringify({ version: SKETCH_DRAFT_VERSION, files: draft.files, activeIndex: 9 }));
    expect(loadSketchDraft()?.activeIndex).toBe(0);
  });

  it("survives blocked storage", () => {
    vi.spyOn(globalThis, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(saveSketchDraft(draft)).toBe("unavailable");
    expect(loadSketchDraft()).toBeNull();
    expect(() => clearSketchDraft()).not.toThrow();
  });

  it("survives a storage that throws on write, read and remove", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(saveSketchDraft(draft)).toBe("unavailable");
    expect(loadSketchDraft()).toBeNull();
    expect(() => clearSketchDraft()).not.toThrow();
  });
});
