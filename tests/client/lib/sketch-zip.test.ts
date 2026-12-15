import { strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readSketchZip, sketchZip } from "@/lib/sketch-zip";

const zip = (entries: Record<string, string>) =>
  zipSync(Object.fromEntries(Object.entries(entries).map(([name, text]) => [name, strToU8(text)])));

async function bytesOf(blob: Blob): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.onerror = () => reject(reader.error);
    reader.readAsArrayBuffer(blob);
  });
}

describe("sketchZip", () => {
  const files = [
    { name: "Blink.ino", content: "void setup() {} // Lüfter ✓" },
    { name: "pins.h", content: "#define LED 13" },
    { name: "empty.h", content: "" },
  ];

  it("packs the files into the sketch folder", async () => {
    const entries = unzipSync(await bytesOf(await sketchZip("Blink", files)));
    expect(Object.keys(entries)).toEqual(["Blink/Blink.ino", "Blink/pins.h", "Blink/empty.h"]);
  });

  it("reads back what it wrote", async () => {
    const result = await readSketchZip(await bytesOf(await sketchZip("Blink", files)));
    expect(result).toEqual({ status: "ok", files, skipped: 0 });
  });
});

describe("readSketchZip", () => {
  it("ignores macOS leftovers and counts other files as skipped", async () => {
    const result = await readSketchZip(
      zip({
        "__MACOSX/Blink/._Blink.ino": "x",
        ".DS_Store": "x",
        "README.md": "x",
        "Blink/Blink.ino": "main",
      }),
    );
    expect(result).toEqual({ status: "ok", files: [{ name: "Blink.ino", content: "main" }], skipped: 1 });
  });

  it("reads a flat ZIP", async () => {
    const result = await readSketchZip(zip({ "a.ino": "a", "b.h": "b" }));
    expect(result).toMatchObject({ status: "ok", files: [{ name: "a.ino" }, { name: "b.h" }] });
  });

  it("rejects the same file name in two folders", async () => {
    const result = await readSketchZip(zip({ "one/x.h": "1", "two/x.h": "2" }));
    expect(result).toMatchObject({ status: "error", title: "Invalid ZIP" });
  });

  it("rejects too many entries", async () => {
    const entries = Object.fromEntries(Array.from({ length: 51 }, (_, i) => [`h${i}.h`, "x"]));
    expect(await readSketchZip(zip(entries))).toMatchObject({ status: "error", title: "ZIP too large" });
  });

  it("rejects an entry above 1 MiB", async () => {
    const result = await readSketchZip(zip({ "big.h": "x".repeat(1024 * 1024 + 1) }));
    expect(result).toMatchObject({ status: "error", title: "ZIP too large" });
  });

  it("rejects bytes that are no ZIP", async () => {
    const result = await readSketchZip(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]));
    expect(result).toMatchObject({ status: "error", title: "Invalid ZIP" });
  });

  it("rejects a ZIP without sketch files", async () => {
    expect(await readSketchZip(zip({ "notes.txt": "x" }))).toMatchObject({ status: "error", title: "No sketch files" });
  });
});
