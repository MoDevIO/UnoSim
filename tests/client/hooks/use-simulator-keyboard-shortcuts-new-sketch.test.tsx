import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSimulatorKeyboardShortcuts } from "../../../client/src/hooks/use-simulator-keyboard-shortcuts";
import { getServerCapabilities } from "@/lib/server-capabilities";

function createOptions(handleNewSketch?: () => void) {
  return {
    isMac: false,
    simulationStatus: "idle" as const,
    compilePending: false,
    startPending: false,
    capabilities: getServerCapabilities(true),
    handleCompile: vi.fn(),
    handleCompileAndStart: vi.fn(),
    handleStop: vi.fn(),
    handleFormatCode: vi.fn(),
    handleNewFile: vi.fn(),
    ...(handleNewSketch ? { handleNewSketch } : {}),
    setDebugMode: vi.fn(),
    toast: vi.fn(),
  };
}

function fireKeyDown(opts: KeyboardEventInit & { key: string }): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ...opts });
  globalThis.dispatchEvent(event);
  return event;
}

describe("New Sketch shortcut", () => {
  beforeEach(() => {
    vi.stubGlobal("localStorage", { getItem: vi.fn(() => null), setItem: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("Ctrl+Alt+N triggers handleNewSketch and keeps the key from the browser", () => {
    const handleNewSketch = vi.fn();
    const options = createOptions(handleNewSketch);
    renderHook(() => useSimulatorKeyboardShortcuts(options));

    const event = fireKeyDown({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    expect(handleNewSketch).toHaveBeenCalledTimes(1);
    expect(options.handleNewFile).not.toHaveBeenCalled();
    expect(event.defaultPrevented).toBe(true);
  });

  it("Cmd+Option+N on macOS matches the physical key, since Option+N types a dead key", () => {
    const handleNewSketch = vi.fn();
    renderHook(() => useSimulatorKeyboardShortcuts({ ...createOptions(handleNewSketch), isMac: true }));

    fireKeyDown({ key: "Dead", code: "KeyN", metaKey: true, altKey: true });
    expect(handleNewSketch).toHaveBeenCalledTimes(1);
  });

  it("Ctrl+Alt+Shift+N stays New File", () => {
    const handleNewSketch = vi.fn();
    const options = createOptions(handleNewSketch);
    renderHook(() => useSimulatorKeyboardShortcuts(options));

    fireKeyDown({ key: "N", code: "KeyN", ctrlKey: true, altKey: true, shiftKey: true });
    expect(handleNewSketch).not.toHaveBeenCalled();
    expect(options.handleNewFile).toHaveBeenCalledTimes(1);
  });

  it("leaves Ctrl+Alt+N to the browser without a handler", () => {
    renderHook(() => useSimulatorKeyboardShortcuts(createOptions()));
    const event = fireKeyDown({ key: "n", code: "KeyN", ctrlKey: true, altKey: true });
    expect(event.defaultPrevented).toBe(false);
  });
});
