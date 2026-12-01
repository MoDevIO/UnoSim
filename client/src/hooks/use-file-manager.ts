import { useRef, useCallback, useState } from "react";

type FileEntry = { name: string; path?: string; content: string };

interface UseFileManagerOptions {
  tabs?: Array<{ name: string; path?: string; content: string }>;
  onFilesLoaded?: (files: FileEntry[], replaceAll: boolean) => void;
  toast?: (params: { title: string; description?: string; variant?: string }) => void;
  /** The name the learner gave the sketch file in the browser's save dialog, when it differs from the tab's. */
  onMainFileSaved?: (name: string) => void;
}

type SaveFilePicker = (options: {
  suggestedName: string;
  types: Array<{ description: string; accept: Record<string, string[]> }>;
}) => Promise<{ name: string; createWritable: () => Promise<{ write: (data: string) => Promise<void>; close: () => Promise<void> }> }>;

function downloadFile(tab: { name: string; content: string }): void {
  const element = document.createElement("a");
  element.setAttribute("href", "data:text/plain;charset=utf-8," + encodeURIComponent(tab.content));
  element.setAttribute("download", tab.name);
  element.style.display = "none";
  document.body.appendChild(element);
  element.click();
  element.remove();
}

/**
 * A plain download never tells the page the name chosen in the save dialog. Where the browser has a save
 * picker (Chrome, Edge), the sketch file is saved through it and its chosen name returned; "cancelled" when
 * the learner closes the dialog, "unsupported" when there is no picker or it may not be used here.
 */
type PickerSave = { status: "saved"; name: string } | { status: "cancelled" } | { status: "unsupported" };

async function saveSketchWithPicker(main: { name: string; content: string }): Promise<PickerSave> {
  const picker = (globalThis as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker;
  if (typeof picker !== "function" || !main.name.endsWith(".ino")) return { status: "unsupported" };
  let handle: Awaited<ReturnType<SaveFilePicker>>;
  try {
    handle = await picker({
      suggestedName: main.name,
      types: [{ description: "Arduino sketch", accept: { "text/plain": [".ino"] } }],
    });
  } catch (error) {
    return { status: error instanceof DOMException && error.name === "AbortError" ? "cancelled" : "unsupported" };
  }
  const writable = await handle.createWritable();
  await writable.write(main.content);
  await writable.close();
  return { status: "saved", name: handle.name.endsWith(".ino") ? handle.name : main.name };
}

export function useFileManager({ tabs = [], onFilesLoaded, toast, onMainFileSaved }: UseFileManagerOptions = {}) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [lastLoadedFiles, setLastLoadedFiles] = useState<FileEntry[] | null>(null);

  const onLoadFiles = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const downloadAllFiles = useCallback(async (providedTabs?: Array<{ name: string; path?: string; content: string }>) => {
    const which = providedTabs ?? tabs ?? [];
    if (!which || which.length === 0) {
      try {
        toast?.({ title: "Nothing to download", description: "There are no open files to download" });
      } catch {}
      return;
    }

    const [main, ...rest] = which;
    let saved: PickerSave;
    try {
      saved = await saveSketchWithPicker(main!);
    } catch (error) {
      toast?.({ title: "Save failed", description: error instanceof Error ? error.message : String(error), variant: "destructive" });
      return;
    }
    if (saved.status === "cancelled") return;
    const downloads = saved.status === "unsupported" ? which : rest;
    if (saved.status === "saved" && saved.name !== main!.name) onMainFileSaved?.(saved.name);

    downloads.forEach((tab, index) => {
      setTimeout(() => downloadFile(tab), index * 200);
    });

    setTimeout(() => {
      try {
        toast?.({ title: "Download started", description: `${which.length} file(s) will be downloaded` });
      } catch {}
    }, downloads.length * 200 + 100);
  }, [onMainFileSaved, tabs, toast]);

  const handleHiddenFileInput = useCallback(async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fl = e.target.files;
    if (!fl || fl.length === 0) return;
    const files: FileEntry[] = [];
    for (const f of Array.from(fl)) {
      if (!f.name.endsWith(".ino") && !f.name.endsWith(".h")) continue;
      try {
        const txt = await f.text();
        files.push({ name: f.name, path: f.name, content: txt });
      } catch {}
    }
    if (files.length > 0) {
      setLastLoadedFiles(files);
      onFilesLoaded?.(files, false);
    }
    // clear input value to allow re-upload of same file
    if (fileInputRef.current) fileInputRef.current.value = "";
  }, [onFilesLoaded]);

  return {
    fileInputRef,
    onLoadFiles,
    downloadAllFiles,
    handleHiddenFileInput,
    lastLoadedFiles,
  } as const;
}
