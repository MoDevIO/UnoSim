import { useEffect } from "react";
import type { ToastFn } from "@/hooks/use-toast";
import type { ServerCapabilities } from "@/lib/server-capabilities";
import { DEBUG_MODE_SETTING, readSetting } from "@/lib/settings-store";
import { Logger } from "@shared/logger";

const logger = new Logger("Usesimulatorkeyboardshortcuts");

type UseSimulatorKeyboardShortcutsOptions = {
  isMac: boolean;
  simulationStatus: "idle" | "running" | "compiling" | "queued" | "paused";
  compilePending: boolean;
  startPending: boolean;
  capabilities: ServerCapabilities;
  handleCompile: () => void;
  handleCompileAndStart: () => void;
  handleStop: () => void;
  handleFormatCode: () => void;
  handleNewFile: () => void;
  /** Meta/Ctrl + Alt + N; without a handler the keys stay with the browser. */
  handleNewSketch?: () => void;
  setDebugMode: (value: boolean) => void;
  toast: ToastFn;
};

interface Shortcut {
  /** `hasModifier`: the platform's modifier (⌘ on macOS, Ctrl elsewhere) is held. */
  readonly matches: (event: KeyboardEvent, hasModifier: boolean) => boolean;
  /** A matching key that may not run is still kept from the browser. */
  readonly enabled: boolean;
  readonly run: () => void;
}

const isCompileAndStartKey: Shortcut["matches"] = (event, hasModifier) =>
  hasModifier && event.key.toLowerCase() === "u";

const isFormatKey: Shortcut["matches"] = (event, hasModifier) =>
  hasModifier && event.shiftKey && event.key.toLowerCase() === "f";

/** Option+N types a dead key on macOS, so the physical key decides. */
const isNewSketchKey: Shortcut["matches"] = (event, hasModifier) =>
  hasModifier && event.altKey && !event.shiftKey && event.code === "KeyN";

const isNewFileKey: Shortcut["matches"] = (event, hasModifier) =>
  hasModifier && event.altKey && event.shiftKey && (event.key.toLowerCase() === "n" || event.code === "KeyN");

/** Runs the first shortcut that matches; the others do not see the key. */
function runShortcut(event: KeyboardEvent, hasModifier: boolean, shortcuts: readonly Shortcut[]): void {
  const shortcut = shortcuts.find(({ matches }) => matches(event, hasModifier));
  if (!shortcut) return;
  event.preventDefault();
  if (shortcut.enabled) shortcut.run();
}

/** An Escape inside an open dialog belongs to the dialog (close, Cancel), not to Stop. */
function isInsideDialog(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest('dialog[open], [role="dialog"], [role="alertdialog"]') !== null;
}

export function useSimulatorKeyboardShortcuts({
  isMac,
  simulationStatus,
  compilePending,
  startPending,
  capabilities,
  handleCompile,
  handleCompileAndStart,
  handleStop,
  handleFormatCode,
  handleNewFile,
  handleNewSketch,
  setDebugMode,
  toast,
}: UseSimulatorKeyboardShortcutsOptions) {
  // Debug mode toggle (⌘+D / Ctrl+D)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const isModifierPressed = e.metaKey || e.ctrlKey;
      if (isModifierPressed && !e.altKey && !e.shiftKey && (e.key === "d" || e.key === "D")) {
        e.preventDefault();
        e.stopImmediatePropagation();

        const newValue = !readSetting(DEBUG_MODE_SETTING);

        try {
          setDebugMode(newValue);

          toast({
            title: newValue ? "Debug Mode Enabled" : "Debug Mode Disabled",
            description: newValue
              ? "Telemetry displays are now visible"
              : "Telemetry displays are now hidden",
          });
        } catch (err) {
          logger.error(`Failed to toggle debug mode: ${String(err)}`);
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => document.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [isMac, setDebugMode, toast]);

  // Application-level hotkeys (F5, Escape, ⌘/Ctrl+U)
  useEffect(() => {
    const canStop = simulationStatus === "running" && capabilities.canSimulate;
    const canCompile = capabilities.canCompile && !compilePending;
    const shortcuts: Shortcut[] = [
      // F5: Compile only
      { matches: (e) => e.key === "F5", enabled: canCompile, run: handleCompile },
      // Escape: Stop simulation, unless it closes a dialog
      { matches: (e) => canStop && e.key === "Escape" && !isInsideDialog(e.target), enabled: true, run: handleStop },
      // Meta/Ctrl + U: Compile and start
      { matches: isCompileAndStartKey, enabled: canCompile && capabilities.canSimulate && !startPending, run: handleCompileAndStart },
      // Meta/Ctrl + Shift + F: Format code
      { matches: isFormatKey, enabled: true, run: handleFormatCode },
      // Meta/Ctrl + Alt + N: New sketch
      ...(handleNewSketch ? [{ matches: isNewSketchKey, enabled: true, run: handleNewSketch }] : []),
      // Meta/Ctrl + Alt + Shift + N: New file (less likely to be caught by browser menu shortcuts)
      { matches: isNewFileKey, enabled: true, run: handleNewFile },
    ];

    // The shortcuts also work while focus is inside an editor or input, for example the main editor.
    const handleKeyDown = (e: KeyboardEvent) => runShortcut(e, isMac ? e.metaKey : e.ctrlKey, shortcuts);

    globalThis.addEventListener("keydown", handleKeyDown, { capture: true });
    return () => globalThis.removeEventListener("keydown", handleKeyDown, { capture: true });
  }, [
    compilePending,
    startPending,
    capabilities,
    simulationStatus,
    isMac,
    handleCompile,
    handleCompileAndStart,
    handleStop,
    handleFormatCode,
    handleNewFile,
    handleNewSketch,
  ]);
}
