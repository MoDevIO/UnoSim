import { useCallback, useEffect, useRef } from "react";
import type { MutableRefObject } from "react";
import { clearSketchDraft, loadSketchDraft, saveSketchDraft, type SketchDraft } from "@/lib/sketch-draft";
import { generateUuidV4 } from "@/lib/uuid";
import type { ToastFn } from "@/hooks/use-toast";

/** How long the files rest before the draft is written. */
export const SKETCH_DRAFT_SAVE_DELAY_MS = 500;
/** Long enough to read the notice and reach "Discard" (a duration chosen in the settings still wins). */
const RESTORED_TOAST_DURATION_MS = 15000;

interface DraftTab {
  id: string;
  name: string;
  path?: string;
  content: string;
}

interface UseSketchDraftParams {
  tabs: DraftTab[];
  setTabs: (tabs: DraftTab[]) => void;
  activeTabId: string | null;
  setActiveTabId: (id: string | null) => void;
  /** The editor holds the active file: its tab gets the content on a tab change only. */
  code: string;
  setCode: (code: string) => void;
  setIsModified: (value: boolean) => void;
  /** True while only the untouched start sketch is open: there is nothing to keep. */
  hasOnlyDefaultSketch: boolean;
  /** Set while the files come from a draft, so the start sketch does not overwrite the editor. */
  draftRestoredRef: MutableRefObject<boolean>;
  resetToDefaultSketch: () => void;
  toast: ToastFn;
}

/** The files as the draft keeps them; the active tab takes the editor's code. */
export function buildDraft(tabs: readonly DraftTab[], activeTabId: string | null, code: string): SketchDraft {
  const files = tabs.map((tab) => ({
    name: tab.name,
    ...(tab.path === undefined ? {} : { path: tab.path }),
    content: tab.id === activeTabId ? code : tab.content,
  }));
  return { files, activeIndex: Math.max(0, tabs.findIndex((tab) => tab.id === activeTabId)) };
}

function newTabId(): string {
  return generateUuidV4().replaceAll("-", "").slice(0, 9);
}

/**
 * Keeps the sketch draft in the tab's sessionStorage (decision D-2): written when the files rest, restored
 * once at the start with a notice and a "Discard" action. Files loaded from outside afterwards (an example,
 * an opened file, the external API) replace the draft; `dropRestoredDraft` is for the latter.
 */
export function useSketchDraft(params: UseSketchDraftParams): { dropRestoredDraft: () => void; supersedeRestoredDraft: () => void } {
  const {
    tabs, setTabs, activeTabId, setActiveTabId, code, setCode, setIsModified, hasOnlyDefaultSketch,
    draftRestoredRef, resetToDefaultSketch, toast,
  } = params;
  const restoreAttempted = useRef(false);
  const dismissNotice = useRef<(() => void) | null>(null);

  // The notice outlives the render it was made in: "Discard" must reset with the start sketch known by then.
  const resetRef = useRef(resetToDefaultSketch);
  resetRef.current = resetToDefaultSketch;

  const discard = useCallback(() => {
    // Files opened since then replaced the draft: there is nothing left to discard.
    if (!draftRestoredRef.current) return;
    clearSketchDraft();
    resetRef.current();
  }, [draftRestoredRef]);

  useEffect(() => {
    if (restoreAttempted.current) return;
    restoreAttempted.current = true;
    const draft = loadSketchDraft();
    if (!draft) return;
    const restored = draft.files.map((file) => ({ id: newTabId(), name: file.name, path: file.path ?? file.name, content: file.content }));
    const active = restored[draft.activeIndex] ?? restored[0];
    if (!active) return;
    draftRestoredRef.current = true;
    setTabs(restored);
    setActiveTabId(active.id);
    setCode(active.content);
    setIsModified(false);
    const notice = toast({
      title: "Draft restored",
      description: "Your sketch from before the reload is back.",
      duration: RESTORED_TOAST_DURATION_MS,
      action: { label: "Discard", altText: "Discard the restored draft and return to the default sketch", onClick: discard },
    });
    dismissNotice.current = notice.dismiss;
  }, [discard, draftRestoredRef, setActiveTabId, setCode, setIsModified, setTabs, toast]);

  const latest = useRef({ tabs, activeTabId, code, hasOnlyDefaultSketch });
  latest.current = { tabs, activeTabId, code, hasOnlyDefaultSketch };

  const persist = useCallback(() => {
    const current = latest.current;
    // Nothing is open yet (the start sketch is still loading): a stored draft must stay for the restore.
    if (current.tabs.length === 0) return;
    if (current.hasOnlyDefaultSketch) clearSketchDraft();
    else saveSketchDraft(buildDraft(current.tabs, current.activeTabId, current.code));
  }, []);

  useEffect(() => {
    const timer = globalThis.setTimeout(persist, SKETCH_DRAFT_SAVE_DELAY_MS);
    return () => globalThis.clearTimeout(timer);
  }, [tabs, activeTabId, code, hasOnlyDefaultSketch, persist]);

  // A reload right after typing must not lose the last half second.
  useEffect(() => {
    globalThis.addEventListener("pagehide", persist);
    return () => globalThis.removeEventListener("pagehide", persist);
  }, [persist]);

  /** Other files took the draft's place: the notice and its "Discard" action no longer apply. */
  const supersedeRestoredDraft = useCallback(() => {
    draftRestoredRef.current = false;
    dismissNotice.current?.();
    dismissNotice.current = null;
  }, [draftRestoredRef]);

  /** A project loaded from outside replaces the restored one, files and all. */
  const dropRestoredDraft = useCallback(() => {
    if (!draftRestoredRef.current) return;
    supersedeRestoredDraft();
    resetRef.current();
  }, [draftRestoredRef, supersedeRestoredDraft]);

  return { dropRestoredDraft, supersedeRestoredDraft };
}
