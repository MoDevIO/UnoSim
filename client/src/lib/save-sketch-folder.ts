import type { ProjectFile } from "./sketch-project";

/** The files a save would replace, and the folder they sit in. */
export interface ReplacePrompt {
  readonly folder: string;
  readonly names: readonly string[];
}

export interface FileLike {
  createWritable(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}

export interface DirectoryLike {
  readonly name: string;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<DirectoryLike>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FileLike>;
  isSameEntry?(other: DirectoryLike): Promise<boolean>;
}

/** The chosen folder itself when it is named like the sketch, else its sketch folder (created). */
export async function sketchFolder(chosen: DirectoryLike, sketchName: string): Promise<DirectoryLike> {
  if (chosen.name === sketchName) return chosen;
  return chosen.getDirectoryHandle(sketchName, { create: true });
}

const ABSENT = new Set(["NotFoundError", "TypeMismatchError"]);

/** The names among `names` that exist as files in the folder (a folder of that name does not count). */
export async function existingNames(folder: DirectoryLike, names: readonly string[]): Promise<string[]> {
  const found: string[] = [];
  for (const name of names) {
    try {
      await folder.getFileHandle(name);
      found.push(name);
    } catch (error) {
      if (!(error instanceof DOMException && ABSENT.has(error.name))) throw error;
    }
  }
  return found;
}

/** Writes every file into the folder, replacing the ones that exist; other files stay. */
export async function writeFiles(folder: DirectoryLike, files: readonly ProjectFile[]): Promise<void> {
  for (const { name, content } of files) {
    const writable = await (await folder.getFileHandle(name, { create: true })).createWritable();
    await writable.write(content);
    await writable.close();
  }
}

type DirectoryPicker = (options: { id: string; mode: "readwrite"; startIn: "documents" }) => Promise<DirectoryLike>;

export type FolderPick =
  | { status: "picked"; directory: DirectoryLike }
  | { status: "cancelled" }
  | { status: "unavailable" };

/**
 * The one dialog of "Save All Files": the folder the sketch folder goes into. Called before any `await` of
 * the click, as the browser demands a user gesture. "unavailable" where there is no picker or it may not be
 * used here (Firefox, Safari, a cross-origin frame).
 */
export async function pickSketchbookFolder(): Promise<FolderPick> {
  const picker = (globalThis as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  if (typeof picker !== "function") return { status: "unavailable" };
  try {
    return { status: "picked", directory: await picker.call(globalThis, { id: "unosim-sketchbook", mode: "readwrite", startIn: "documents" }) };
  } catch (error) {
    return { status: error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "unavailable" };
  }
}
