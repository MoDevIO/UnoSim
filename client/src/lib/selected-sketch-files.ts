import { MAX_ZIP_FILE_BYTES, readSketchZip, ZIP_TOO_LARGE } from "./sketch-zip";

export type LoadedFile = { name: string; path?: string; content: string };

export type SelectedFiles =
  | { status: "ok"; files: LoadedFile[]; skipped: number }
  | { status: "error"; title: string; description: string };

const extensionOf = (name: string) => name.slice(Math.max(0, name.lastIndexOf(".")));

const error = (title: string, description: string): SelectedFiles => ({ status: "error", title, description });

const TOO_MANY_INO = error("Too many .ino files", "Only one .ino file can be loaded.");

const withPath = (file: { name: string; content: string }): LoadedFile => ({ ...file, path: file.name });

async function readZip(file: File): Promise<SelectedFiles> {
  if (file.size > MAX_ZIP_FILE_BYTES) return ZIP_TOO_LARGE;
  const result = await readSketchZip(new Uint8Array(await file.arrayBuffer()));
  if (result.status === "error") return result;
  const files = result.files.map(withPath);
  if (files.filter((entry) => entry.name.endsWith(".ino")).length > 1) return TOO_MANY_INO;
  return { status: "ok", files, skipped: result.skipped };
}

/** Reads what the learner picked in "Load Files": .ino and .h files, or one sketch ZIP on its own. */
export async function readSelectedFiles(files: readonly File[]): Promise<SelectedFiles> {
  const isZip = (file: File) => extensionOf(file.name).toLowerCase() === ".zip";
  if (files.some(isZip)) {
    if (files.length > 1) return error("Load a ZIP file on its own", "Select either one ZIP file or .ino and .h files.");
    return readZip(files[0]!);
  }
  for (const file of files) {
    if (![".ino", ".h"].includes(extensionOf(file.name))) {
      return error("Unsupported File Type", `"${file.name}" is not supported. Please only upload .ino and .h files.`);
    }
  }
  if (files.filter((file) => file.name.endsWith(".ino")).length > 1) return TOO_MANY_INO;
  const loaded: LoadedFile[] = [];
  for (const file of files) {
    loaded.push({ name: file.name, path: file.webkitRelativePath || file.name, content: await file.text() });
  }
  return { status: "ok", files: loaded, skipped: 0 };
}
