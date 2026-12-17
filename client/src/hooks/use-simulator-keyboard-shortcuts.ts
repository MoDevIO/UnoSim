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

function runShortcut(
  event: KeyboardEvent,
  matches: boolean,
  shouldRun: boolean,
  action: () => void,
): boolean {
  if (!matches) return false;
  event.preventDefault();
  if (shouldRun) action();
  return true;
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
    const handleKeyDown = (e: KeyboardEvent) => {
      // Always allow global shortcuts, even when focus is inside an editor/input.
      // (Avoid blocking them for the main editor textarea etc.)
      const isModifierPressed = isMac ? e.metaKey : e.ctrlKey;

      // F5: Compile only
      if (runShortcut(e, e.key === "F5", capabilities.canCompile && !compilePending, handleCompile)) return;

      // Escape: Stop simulation, unless it closes a dialog
      if (runShortcut(
        e,
        e.key === "Escape" && !isInsideDialog(e.target) && simulationStatus === "running" && capabilities.canSimulate,
        true,
        handleStop,
      )) return;

      // Meta/Ctrl + U: Compile and start
      if (runShortcut(
        e,
        isModifierPressed && e.key.toLowerCase() === "u",
        capabilities.canCompile && capabilities.canSimulate && !compilePending && !startPending,
        handleCompileAndStart,
      )) return;

      // Meta/Ctrl + Shift + F: Format code
      if (runShortcut(
        e,
        isModifierPressed && e.shiftKey && e.key.toLowerCase() === "f",
        true,
        handleFormatCode,
      )) return;

      // Meta/Ctrl + Alt + N: New sketch. Option+N types a dead key on macOS, so the physical key decides.
      if (handleNewSketch && runShortcut(
        e,
        isModifierPressed && e.altKey && !e.shiftKey && e.code === "KeyN",
        true,
        handleNewSketch,
      )) return;

      // Meta/Ctrl + Alt + Shift + N: New file (less likely to be caught by browser menu shortcuts)
      runShortcut(
        e,
        isModifierPressed && e.altKey && e.shiftKey &&
          (e.key === "n" || e.key === "N" || e.code === "KeyN"),
        true,
        handleNewFile,
      );
    };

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
