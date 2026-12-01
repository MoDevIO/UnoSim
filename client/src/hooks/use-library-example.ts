import { useCallback } from "react";
import { projectLibrariesSchema, type LibraryRequirement } from "@shared/library-requirements";
import { setActiveExternalExampleContext } from "@/lib/external-examples";

type ExampleFile = { name: string; path?: string; content: string };
type Toast = (options: { title: string; description?: string; variant?: "destructive" }) => { dismiss: () => void };

interface LibraryExampleOptions {
  /** Marks the project as it is now; the returned check is true while it is unchanged. */
  readonly markProject: () => () => boolean;
  readonly loadExample: (files: ExampleFile[], title: string) => void;
  readonly replaceLibraries: (libraries: readonly LibraryRequirement[]) => void;
  readonly toast: Toast;
  readonly fetcher?: typeof fetch;
}

/**
 * "Open minimal example", after the dialog's confirmation: files and libraries of the example replace the
 * sketch together. The confirmation covered the sketch as it was; an edit made while the example loads is
 * kept and the example is dropped.
 */
export function useLibraryExample({ markProject, loadExample, replaceLibraries, toast, fetcher = fetch }: LibraryExampleOptions) {
  return useCallback(async (exampleId: string) => {
    const unchanged = markProject();
    const loading = toast({ title: "Loading example …" });
    try {
      const response = await fetcher(`/api/examples/${encodeURIComponent(exampleId)}`);
      const detail = response.ok ? ((await response.json()) as { title?: string; files?: ExampleFile[]; libraries?: unknown }) : undefined;
      const libraries = projectLibrariesSchema.safeParse(detail?.libraries ?? []);
      if (!detail?.files?.length || !libraries.success) throw new Error("invalid example");
      loading.dismiss();
      if (!unchanged()) {
        toast({ title: "Example not loaded", description: "The sketch changed while loading and is kept." });
        return;
      }
      setActiveExternalExampleContext(null);
      loadExample(detail.files, detail.title ?? exampleId);
      replaceLibraries(libraries.data);
      toast({ title: "Example loaded", description: `${detail.title ?? exampleId} replaced the previous sketch.` });
    } catch {
      loading.dismiss();
      toast({ title: "Example could not be loaded", description: "The previous sketch is kept.", variant: "destructive" });
    }
  }, [markProject, loadExample, replaceLibraries, toast, fetcher]);
}
