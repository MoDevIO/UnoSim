import { useCallback, useEffect, useRef, useState } from "react";
import type { ReplacePrompt } from "@/components/features/replace-folder-dialog";
import {
  existingNames,
  pickSketchbookFolder,
  sketchFolder,
  writeFiles,
  type DirectoryLike,
} from "@/lib/save-sketch-folder";
import { projectFiles, type ProjectFile } from "@/lib/sketch-project";
import { downloadBlob, sketchZip } from "@/lib/sketch-zip";

type Tab = { name: string; path?: string; content: string };
type Toast = (params: { title: string; description?: string; variant?: string }) => void;

interface UseFileManagerOptions {
  tabs?: Tab[];
  toast?: Toast;
  /** The sketch was saved under another name than its main tab has (the Arduino IDE needs `<folder>/<folder>.ino`). */
  onSketchRenamed?: (name: string) => void;
}

type SavedProject = { sketchName: string; files: ProjectFile[] };

const failure = (error: unknown) => ({
  title: "Save failed",
  description: error instanceof Error ? error.message : String(error),
  variant: "destructive",
});

export function useFileManager({ tabs = [], toast, onSketchRenamed }: UseFileManagerOptions = {}) {
  const [replacePrompt, setReplacePrompt] = useState<ReplacePrompt | undefined>();
  const resolveReplace = useRef<((replace: boolean) => void) | undefined>(undefined);
  const lastFolder = useRef<{ folder: DirectoryLike; sketchName: string } | undefined>(undefined);

  const answerReplace = useCallback((replace: boolean) => {
    const resolve = resolveReplace.current;
    resolveReplace.current = undefined;
    setReplacePrompt(undefined);
    resolve?.(replace);
  }, []);

  useEffect(() => () => resolveReplace.current?.(false), []);

  const askReplace = useCallback(
    (prompt: ReplacePrompt) =>
      new Promise<boolean>((resolve) => {
        resolveReplace.current = resolve;
        setReplacePrompt(prompt);
      }),
    [],
  );

  /** Writes into the sketch folder; true when written, false when the learner declined to replace files. */
  const saveToFolder = useCallback(
    async (chosen: DirectoryLike, { sketchName, files }: SavedProject): Promise<boolean> => {
      const folder = await sketchFolder(chosen, sketchName);
      const last = lastFolder.current;
      const sameAsBefore = last?.sketchName === sketchName && (await folder.isSameEntry?.(last.folder)) === true;
      const names = sameAsBefore ? [] : await existingNames(folder, files.map((file) => file.name));
      if (names.length > 0 && !(await askReplace({ folder: folder.name, names }))) return false;
      await writeFiles(folder, files);
      lastFolder.current = { folder, sketchName };
      return true;
    },
    [askReplace],
  );

  /**
   * Saves the project as the sketch folder `<sketchName>/` with one dialog: into a folder the learner picks,
   * or, where the browser has no folder picker, as `<sketchName>.zip`. True when saved.
   */
  const downloadAllFiles = useCallback(
    async (providedTabs?: Tab[]): Promise<boolean> => {
      const which = providedTabs ?? tabs;
      if (which.length === 0) {
        toast?.({ title: "Nothing to save", description: "There are no open files to save." });
        return false;
      }
      const project = projectFiles(which);
      if ("error" in project) {
        toast?.(failure(project.error));
        return false;
      }
      // The first await of the click: the folder dialog needs the user gesture.
      const picked = await pickSketchbookFolder();
      if (picked.status === "cancelled") return false;
      const { sketchName, files, renamed } = project;
      const count = files.length;
      let description: string;
      try {
        if (picked.status === "picked") {
          if (!(await saveToFolder(picked.directory, project))) return false;
          description = `Saved ${count} file(s) to the folder "${sketchName}".`;
        } else {
          downloadBlob(await sketchZip(sketchName, files), `${sketchName}.zip`);
          description = `${sketchName}.zip contains the folder "${sketchName}" with ${count} file(s).`;
        }
      } catch (error) {
        toast?.(failure(error));
        return false;
      }
      if (renamed) {
        onSketchRenamed?.(`${sketchName}.ino`);
        description += ` The sketch was renamed to ${sketchName}.ino so the Arduino IDE can open it.`;
      }
      toast?.({ title: picked.status === "picked" ? "Project saved" : "Project downloaded", description });
      return true;
    },
    [onSketchRenamed, saveToFolder, tabs, toast],
  );

  return { downloadAllFiles, replacePrompt, answerReplace } as const;
}
