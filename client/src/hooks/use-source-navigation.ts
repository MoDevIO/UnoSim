import { useCallback, useEffect, useRef, type RefObject } from "react";
import type { SourceLocation } from "@shared/source-project";
import { findTabForSourceLocation } from "@/lib/source-navigation";
import { isSourceLocation, type SourceNavigationTarget } from "@/types/source-navigation";

interface NavigableEditor {
  getValue: () => string;
  goToLine?: (line: number) => void;
}

interface SourceNavigationOptions {
  readonly editorRef: RefObject<NavigableEditor | null>;
  readonly tabs: Parameters<typeof findTabForSourceLocation>[0];
  readonly activeTabId: string | null;
  /** The editor's content: a jump into another tab waits until that tab's content is shown. */
  readonly code: string;
  readonly openTab: (tabId: string) => void;
}

/**
 * Jumps to a line of the project: a bare line number in the open file, a source location in the
 * file it names. Another file is opened first; the jump follows once the editor shows its content.
 */
export function useSourceNavigation({ editorRef, tabs, activeTabId, code, openTab }: SourceNavigationOptions) {
  const pending = useRef<{ tabId: string; location: SourceLocation } | null>(null);

  const navigateToSourceLocation = useCallback((target: SourceNavigationTarget) => {
    const line = isSourceLocation(target) ? target.line : target;
    if (line <= 0) return;
    if (!isSourceLocation(target)) {
      editorRef.current?.goToLine?.(line);
      return;
    }
    const targetTab = findTabForSourceLocation(tabs, target);
    if (!targetTab) return;
    if (targetTab.id === activeTabId) {
      editorRef.current?.goToLine?.(line);
      return;
    }
    pending.current = { tabId: targetTab.id, location: target };
    openTab(targetTab.id);
  }, [editorRef, tabs, activeTabId, openTab]);

  useEffect(() => {
    const jump = pending.current;
    if (jump?.tabId !== activeTabId) return;
    const editor = editorRef.current;
    if (editor?.getValue() !== code) return;
    editor.goToLine?.(jump.location.line);
    pending.current = null;
  }, [editorRef, activeTabId, code]);

  return navigateToSourceLocation;
}
