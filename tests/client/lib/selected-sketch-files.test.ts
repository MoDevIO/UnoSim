import { describe, expect, it } from "vitest";
import { readSelectedFiles } from "@/lib/selected-sketch-files";
import { sketchZip } from "@/lib/sketch-zip";

/** jsdom's File lacks text() and arrayBuffer(): a stand-in with the parts the reader uses. */
function file(name: string, content: string | Uint8Array, size?: number): File {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : content;
  const stub = {
    name,
    size: size ?? bytes.length,
    webkitRelativePath: "",
    text: async () => (typeof content === "string" ? content : new TextDecoder().decode(content)),
    arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
  };
  return stub as unknown as File;
}

async function zipFile(sketchName: string, entries: Array<{ name: string; content: string }>, size?: number) {
  const blob = await sketchZip(sketchName, entries);
  const bytes = await new Promise<Uint8Array>((resolve) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer));
    reader.readAsArrayBuffer(blob);
  });
  return file(`${sketchName}.zip`, bytes, size);
}

describe("readSelectedFiles", () => {
  it("reads .ino and .h files", async () => {
    const result = await readSelectedFiles([file("a.ino", "main"), file("b.h", "head")]);
    expect(result).toEqual({
      status: "ok",
      skipped: 0,
      files: [
        { name: "a.ino", path: "a.ino", content: "main" },
        { name: "b.h", path: "b.h", content: "head" },
      ],
    });
  });

  it("rejects other file types", async () => {
    expect(await readSelectedFiles([file("notes.txt", "x")])).toMatchObject({ status: "error", title: "Unsupported File Type" });
  });

  it("rejects two .ino files", async () => {
    const result = await readSelectedFiles([file("a.ino", "1"), file("b.ino", "2")]);
    expect(result).toMatchObject({ status: "error", title: "Too many .ino files" });
  });

  it("reads one ZIP file", async () => {
    const entries = [
      { name: "Blink.ino", content: "main" },
      { name: "pins.h", content: "pins" },
    ];
    const result = await readSelectedFiles([await zipFile("Blink", entries)]);
    expect(result).toEqual({
      status: "ok",
      skipped: 0,
      files: entries.map((entry) => ({ ...entry, path: entry.name })),
    });
  });

  it("wants a ZIP file on its own", async () => {
    const result = await readSelectedFiles([await zipFile("Blink", [{ name: "Blink.ino", content: "x" }]), file("b.h", "x")]);
    expect(result).toMatchObject({ status: "error", title: "Load a ZIP file on its own" });
  });

  it("rejects a ZIP file above 5 MiB", async () => {
    const big = await zipFile("Blink", [{ name: "Blink.ino", content: "x" }], 5 * 1024 * 1024 + 1);
    expect(await readSelectedFiles([big])).toMatchObject({ status: "error", title: "ZIP too large" });
  });

  it("rejects a ZIP with two .ino files", async () => {
    const result = await readSelectedFiles([
      await zipFile("Two", [
        { name: "a.ino", content: "1" },
        { name: "b.ino", content: "2" },
      ]),
    ]);
    expect(result).toMatchObject({ status: "error", title: "Too many .ino files" });
  });
});
