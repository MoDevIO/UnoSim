import type { ProjectFile } from "./sketch-project";

const MAX_ENTRIES = 50;
const MAX_TOTAL_BYTES = 1024 * 1024;

/** The largest ZIP file "Load Files" reads at all. */
export const MAX_ZIP_FILE_BYTES = 5 * 1024 * 1024;

export const ZIP_TOO_LARGE = {
  status: "error",
  title: "ZIP too large",
  description: "The ZIP file has too many or too large files for a sketch.",
} as const;

/** `<sketchName>.zip` holding the folder `<sketchName>/` with one UTF-8 file per entry. */
export async function sketchZip(sketchName: string, files: readonly ProjectFile[]): Promise<Blob> {
  const { zipSync, strToU8 } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  for (const { name, content } of files) entries[`${sketchName}/${name}`] = strToU8(content);
  return new Blob([zipSync(entries) as BlobPart], { type: "application/zip" });
}

/** Hands the blob to the browser as a download named `filename`. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export type ZipReadResult =
  | { status: "ok"; files: ProjectFile[]; skipped: number }
  | { status: "error"; title: string; description: string };

const baseName = (path: string) => path.slice(path.lastIndexOf("/") + 1);

function isNoise(path: string): boolean {
  return path.endsWith("/") || path.split("/").includes("__MACOSX") || baseName(path).startsWith(".");
}

/** Reads a sketch ZIP for "Load Files": its .ino and .h files, wherever they sit in the archive. */
export async function readSketchZip(data: Uint8Array): Promise<ZipReadResult> {
  const { unzipSync, strFromU8 } = await import("fflate");
  let skipped = 0;
  let count = 0;
  let total = 0;
  let tooLarge = false;
  const names = new Set<string>();
  let duplicate: string | undefined;

  const filter = ({ name: path, originalSize }: { name: string; originalSize: number }): boolean => {
    if (isNoise(path)) return false;
    const name = baseName(path);
    if (!name.endsWith(".ino") && !name.endsWith(".h")) {
      skipped += 1;
      return false;
    }
    count += 1;
    total += originalSize;
    if (count > MAX_ENTRIES || total > MAX_TOTAL_BYTES) tooLarge = true;
    if (names.has(name)) duplicate ??= name;
    names.add(name);
    return !tooLarge;
  };

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(data, { filter });
  } catch {
    return { status: "error", title: "Invalid ZIP", description: "The file could not be read as a ZIP archive." };
  }
  if (tooLarge) return ZIP_TOO_LARGE;
  if (duplicate) {
    return { status: "error", title: "Invalid ZIP", description: `The ZIP file contains ${duplicate} more than once.` };
  }
  const files = Object.entries(entries).map(([path, bytes]) => ({ name: baseName(path), content: strFromU8(bytes) }));
  if (files.length === 0) {
    return { status: "error", title: "No sketch files", description: "The ZIP file contains no .ino or .h files." };
  }
  return { status: "ok", files, skipped };
}
