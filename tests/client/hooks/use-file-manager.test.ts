import { unzipSync } from "fflate";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useFileManager } from "@/hooks/use-file-manager";
import { fakeDirectory } from "../helpers/fake-directory";

const files = [
  { name: "Blink.ino", content: "void setup(){}" },
  { name: "pins.h", content: "#define LED 13" },
];

function setPicker(picker: unknown) {
  (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker = picker;
}

/** Records the downloads (`<a download>` clicks) and the blobs behind them. */
function spyOnDownloads() {
  const downloads: string[] = [];
  const blobs: Blob[] = [];
  const createElement = document.createElement.bind(document);
  vi.spyOn(document, "createElement").mockImplementation((tag: string) => {
    const element = createElement(tag);
    if (tag === "a") vi.spyOn(element, "click").mockImplementation(() => downloads.push(element.getAttribute("download") ?? ""));
    return element;
  });
  URL.createObjectURL = vi.fn((blob: Blob) => {
    blobs.push(blob);
    return "blob:test";
  });
  URL.revokeObjectURL = vi.fn();
  return { downloads, blobs };
}

describe("useFileManager", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    delete (globalThis as { showDirectoryPicker?: unknown }).showDirectoryPicker;
  });

  it("toasts when there is nothing to save", async () => {
    const toast = vi.fn();
    const { result } = renderHook(() => useFileManager({ toast }));
    let saved = true;
    await act(async () => {
      saved = await result.current.downloadAllFiles([]);
    });
    expect(saved).toBe(false);
    expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "Nothing to save" }));
  });

  describe("with a folder picker", () => {
    it("saves the sketch folder into the chosen folder", async () => {
      const fake = fakeDirectory("Sketchbook");
      const picker = vi.fn(async () => fake.handle);
      setPicker(picker);
      const toast = vi.fn();
      const { downloads } = spyOnDownloads();
      const { result } = renderHook(() => useFileManager({ toast }));

      let saved = false;
      await act(async () => {
        saved = await result.current.downloadAllFiles(files);
      });

      expect(saved).toBe(true);
      expect(fake.snapshot()).toEqual({ "Blink/Blink.ino": "void setup(){}", "Blink/pins.h": "#define LED 13" });
      expect(picker).toHaveBeenCalledWith(expect.objectContaining({ id: "unosim-sketchbook", mode: "readwrite" }));
      expect(toast).toHaveBeenCalledWith({ title: "Project saved", description: 'Saved 2 file(s) to the folder "Blink".' });
      expect(downloads).toEqual([]);
    });

    it("calls the picker synchronously, while the click still counts as a gesture", async () => {
      const picker = vi.fn(async () => fakeDirectory("Sketchbook").handle);
      setPicker(picker);
      const { result } = renderHook(() => useFileManager());
      let pending: Promise<boolean> | undefined;
      act(() => {
        pending = result.current.downloadAllFiles(files);
        expect(picker).toHaveBeenCalled();
      });
      await act(async () => {
        await pending;
      });
    });

    it("does nothing when the learner closes the dialog", async () => {
      setPicker(vi.fn(async () => {
        throw new DOMException("closed", "AbortError");
      }));
      const toast = vi.fn();
      const { downloads } = spyOnDownloads();
      const { result } = renderHook(() => useFileManager({ toast }));
      let saved = true;
      await act(async () => {
        saved = await result.current.downloadAllFiles(files);
      });
      expect(saved).toBe(false);
      expect(toast).not.toHaveBeenCalled();
      expect(downloads).toEqual([]);
    });

    it("falls back to a ZIP when the picker may not be used here", async () => {
      setPicker(vi.fn(async () => {
        throw new DOMException("cross-origin frame", "SecurityError");
      }));
      const toast = vi.fn();
      const { downloads, blobs } = spyOnDownloads();
      const { result } = renderHook(() => useFileManager({ toast }));
      await act(async () => {
        await result.current.downloadAllFiles(files);
      });
      expect(downloads).toEqual(["Blink.zip"]);
      expect(blobs).toHaveLength(1);
      expect(toast).toHaveBeenCalledWith({
        title: "Project downloaded",
        description: 'Blink.zip contains the folder "Blink" with 2 file(s).',
      });
    });

    it("asks before replacing files and writes nothing on Cancel", async () => {
      const fake = fakeDirectory("Sketchbook", { "Blink/Blink.ino": "old" });
      setPicker(vi.fn(async () => fake.handle));
      const { result } = renderHook(() => useFileManager());
      let pending: Promise<boolean> | undefined;
      await act(async () => {
        pending = result.current.downloadAllFiles(files);
      });
      expect(result.current.replacePrompt).toEqual({ folder: "Blink", names: ["Blink.ino"] });
      let saved = true;
      await act(async () => {
        result.current.answerReplace(false);
        saved = (await pending)!;
      });
      expect(saved).toBe(false);
      expect(fake.snapshot()).toEqual({ "Blink/Blink.ino": "old" });
      expect(result.current.replacePrompt).toBeUndefined();
    });

    it("replaces the files after Replace and does not ask again for the same folder", async () => {
      const fake = fakeDirectory("Sketchbook", { "Blink/Blink.ino": "old", "Blink/other.h": "kept" });
      setPicker(vi.fn(async () => fake.handle));
      const { result } = renderHook(() => useFileManager());
      let pending: Promise<boolean> | undefined;
      await act(async () => {
        pending = result.current.downloadAllFiles(files);
      });
      await act(async () => {
        result.current.answerReplace(true);
        await pending;
      });
      expect(fake.snapshot()).toEqual({ "Blink/Blink.ino": "void setup(){}", "Blink/pins.h": "#define LED 13", "Blink/other.h": "kept" });

      await act(async () => {
        await result.current.downloadAllFiles(files);
      });
      expect(result.current.replacePrompt).toBeUndefined();
    });

    it("asks again for another sketch name in a folder with files of that name", async () => {
      const fake = fakeDirectory("Sketchbook", { "Fade/Fade.ino": "old" });
      setPicker(vi.fn(async () => fake.handle));
      const { result } = renderHook(() => useFileManager());
      await act(async () => {
        await result.current.downloadAllFiles(files);
      });
      let pending: Promise<boolean> | undefined;
      await act(async () => {
        pending = result.current.downloadAllFiles([{ name: "Fade.ino", content: "fade" }]);
      });
      expect(result.current.replacePrompt).toEqual({ folder: "Fade", names: ["Fade.ino"] });
      await act(async () => {
        result.current.answerReplace(false);
        await pending;
      });
    });

    it("reports a write error", async () => {
      const fake = fakeDirectory("Sketchbook");
      fake.failWrites();
      setPicker(vi.fn(async () => fake.handle));
      const toast = vi.fn();
      const { result } = renderHook(() => useFileManager({ toast }));
      let saved = true;
      await act(async () => {
        saved = await result.current.downloadAllFiles(files);
      });
      expect(saved).toBe(false);
      expect(toast).toHaveBeenCalledWith({ title: "Save failed", description: "disk full", variant: "destructive" });
    });

    it("saves under an Arduino-valid name and reports the rename", async () => {
      const fake = fakeDirectory("Sketchbook");
      setPicker(vi.fn(async () => fake.handle));
      const onSketchRenamed = vi.fn();
      const toast = vi.fn();
      const { result } = renderHook(() => useFileManager({ onSketchRenamed, toast }));
      await act(async () => {
        await result.current.downloadAllFiles([{ name: "Mein Sketch.ino", content: "x" }]);
      });
      expect(fake.snapshot()).toEqual({ "Mein_Sketch/Mein_Sketch.ino": "x" });
      expect(onSketchRenamed).toHaveBeenCalledWith("Mein_Sketch.ino");
      expect(toast).toHaveBeenCalledWith(
        expect.objectContaining({ description: expect.stringContaining("The sketch was renamed to Mein_Sketch.ino") }),
      );
    });

    it("does not report a rename when the learner cancels", async () => {
      setPicker(vi.fn(async () => {
        throw new DOMException("closed", "AbortError");
      }));
      const onSketchRenamed = vi.fn();
      const { result } = renderHook(() => useFileManager({ onSketchRenamed }));
      await act(async () => {
        await result.current.downloadAllFiles([{ name: "Mein Sketch.ino", content: "x" }]);
      });
      expect(onSketchRenamed).not.toHaveBeenCalled();
    });
  });

  describe("without a folder picker", () => {
    it("downloads a ZIP with the sketch folder", async () => {
      const { downloads, blobs } = spyOnDownloads();
      const { result } = renderHook(() => useFileManager());
      let saved = false;
      await act(async () => {
        saved = await result.current.downloadAllFiles(files);
      });
      expect(saved).toBe(true);
      expect(downloads).toEqual(["Blink.zip"]);
      const bytes = await new Promise<Uint8Array>((resolve) => {
        const reader = new FileReader();
        reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
        reader.readAsArrayBuffer(blobs[0]!);
      });
      expect(Object.keys(unzipSync(bytes))).toEqual(["Blink/Blink.ino", "Blink/pins.h"]);
    });
  });
});
