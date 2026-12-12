/**
 * useFileSystem Hook
 *
 * Orchestrates file system operations and state management.
 * Aggregates sketch management, code editor state, and file I/O operations.
 *
 * This hook coordinates:
 * - Current sketch selection and caching
 * - Code editor content tracking
 * - Modification state (isModified flag)
 * - Integration with sketch tabs and file manager
 */

import { useState, useCallback, useEffect, useRef, Dispatch, SetStateAction } from "react";
import type { Sketch } from "@shared/schema";
import { useSketchTabs } from "./use-sketch-tabs";
import { useFileManager } from "./use-file-manager";
import { generateUuidV4 } from "@/lib/uuid";

/**
 * True while nothing but the start sketch is open, unchanged in name and content (or nothing at all):
 * opening another sketch over it needs no confirmation.
 */
export function isOnlyDefaultSketch(
  tabs: ReadonlyArray<{ name: string }>,
  code: string,
  defaultSketch: Pick<Sketch, "name" | "content"> | null,
): boolean {
  if (tabs.length === 0) return code === "";
  return tabs.length === 1 && defaultSketch !== null && tabs[0]?.name === defaultSketch.name && code === defaultSketch.content;
}

/**
 * File system state and operations
 */
interface FileSystemState {
  /** Currently active sketch */
  currentSketch: Sketch | null;
  /** Code content in the editor */
  code: string;
  /** Whether the current code has unsaved changes */
  isModified: boolean;
  /** Only the untouched start sketch is open, so replacing it loses nothing. */
  hasOnlyDefaultSketch: boolean;
}

/**
 * File system operations
 */
interface FileSystemOperations {
  /** Set the active sketch */
  setCurrentSketch: Dispatch<SetStateAction<Sketch | null>>;
  /** Update the code content */
  setCode: Dispatch<SetStateAction<string>>;
  /** Synchronously tracks the latest code during batched React updates. */
  codeRef: React.MutableRefObject<string>;
  /** Mark code as modified or saved */
  setIsModified: Dispatch<SetStateAction<boolean>>;
  /** Initialize default sketch when available */
  initializeDefaultSketch: (sketches: Sketch[] | undefined) => void;
  /** Set while the files come from a restored draft: the start sketch must not overwrite the editor. */
  draftRestoredRef: React.MutableRefObject<boolean>;
  /** Replaces all files by the start sketch (an empty workspace while it is not loaded yet). */
  resetToDefaultSketch: () => void;
}

/**
 * Return type for useFileSystem hook
 */
interface UseFileSystemResult extends FileSystemState, FileSystemOperations {
  /** Access to sketch tabs management */
  tabs: ReturnType<typeof useSketchTabs>["tabs"];
  activeTabId: ReturnType<typeof useSketchTabs>["activeTabId"];
  setActiveTabId: ReturnType<typeof useSketchTabs>["setActiveTabId"];
  setTabs: ReturnType<typeof useSketchTabs>["setTabs"];
  /** Access to file manager operations */
  fileInputRef: ReturnType<typeof useFileManager>["fileInputRef"];
  onLoadFiles: ReturnType<typeof useFileManager>["onLoadFiles"];
  downloadAllFiles: ReturnType<typeof useFileManager>["downloadAllFiles"];
  handleHiddenFileInput: ReturnType<typeof useFileManager>["handleHiddenFileInput"];
}

/**
 * Parameters for useFileSystem
 */
interface UseFileSystemParams {
  /** Sketches available from the sketch tabs hook result */
  sketches: Sketch[] | undefined;
}

/**
 * Hook that manages file system state and operations.
 * Provides a unified interface for sketch management and code editing.
 *
 * @param params Configuration with available sketches
 * @returns File system state, operations, and integrated sub-hook interfaces
 */
export function useFileSystem(params: UseFileSystemParams): UseFileSystemResult {
  const [currentSketch, setCurrentSketch] = useState<Sketch | null>(null);
  const [code, setCode] = useState("");
  const codeRef = useRef("");
  const setCodeWithRef = useCallback<Dispatch<SetStateAction<string>>>((nextCode) => {
    if (typeof nextCode === "function") {
      setCode((previousCode) => {
        const nextValue = nextCode(previousCode);
        codeRef.current = nextValue;
        return nextValue;
      });
      return;
    }
    codeRef.current = nextCode;
    setCode(nextCode);
  }, [setCode]);
  const [isModified, setIsModified] = useState(false);
  const draftRestoredRef = useRef(false);

  // Get sketch tabs management
  const { tabs, setTabs, activeTabId, setActiveTabId } = useSketchTabs();

  // Get file manager for I/O operations
  // Pass minimal required params: tabs (empty array if not available)
  const fileManager = useFileManager({
    tabs: tabs || [],
  });

  // Initialize default sketch when sketches become available
  const initializeDefaultSketch = useCallback(
    (availableSketches: Sketch[] | undefined) => {
      if (availableSketches && availableSketches.length > 0 && !currentSketch) {
        const defaultSketch = availableSketches[0];
        setCurrentSketch(defaultSketch);

        // Ensure the default sketch is visible as a tab (so the user can’t accidentally close it)
        setTabs((prevTabs) => {
          if (prevTabs.length > 0) return prevTabs;

          const tabId = `tab-${Date.now()}-${generateUuidV4().slice(0, 7)}`;
          setActiveTabId(tabId);
          return [
            {
              id: tabId,
              name: defaultSketch.name,
              path: defaultSketch.name,
              content: defaultSketch.content,
            },
          ];
        });

        if (!draftRestoredRef.current && !codeRef.current && defaultSketch.content) {
          setCodeWithRef(defaultSketch.content);
        }
      }
    },
    [currentSketch, setActiveTabId, setTabs, setCodeWithRef],
  );

  const resetToDefaultSketch = useCallback(() => {
    draftRestoredRef.current = false;
    if (!currentSketch) {
      // The start sketch is not loaded yet: it fills the empty workspace as soon as it arrives.
      setTabs([]);
      setActiveTabId(null);
      setCodeWithRef("");
    } else {
      const tabId = `tab-${Date.now()}-${generateUuidV4().slice(0, 7)}`;
      setTabs([{ id: tabId, name: currentSketch.name, path: currentSketch.name, content: currentSketch.content }]);
      setActiveTabId(tabId);
      setCodeWithRef(currentSketch.content);
    }
    setIsModified(false);
  }, [currentSketch, setActiveTabId, setTabs, setCodeWithRef]);

  // Initialize on sketch load
  useEffect(() => {
    initializeDefaultSketch(params.sketches);
  }, [params.sketches, initializeDefaultSketch]);

  const hasOnlyDefaultSketch = isOnlyDefaultSketch(tabs, code, currentSketch);

  return {
    // State
    currentSketch,
    code,
    isModified,
    hasOnlyDefaultSketch,
    // Operations
    setCurrentSketch,
    setCode: setCodeWithRef,
    codeRef,
    setIsModified,
    initializeDefaultSketch,
    draftRestoredRef,
    resetToDefaultSketch,
    // Sketch tabs integration
    tabs,
    activeTabId,
    setActiveTabId,
    setTabs,
    // File manager integration
    ...fileManager,
  };
}
