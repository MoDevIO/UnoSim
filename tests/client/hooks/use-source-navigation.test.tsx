import { describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useSourceNavigation } from "../../../client/src/hooks/use-source-navigation";

const tabs = [
  { id: "main", name: "sketch.ino", path: "sketch.ino" },
  { id: "lib", name: "helper.h", path: "src/helper.h" },
];
const contents: Record<string, string> = { main: "void setup(){}", lib: "int helper();" };

function setup() {
  let shown = contents.main;
  const editor = { getValue: vi.fn(() => shown), goToLine: vi.fn() };
  const openTab = vi.fn();
  const hook = renderHook(
    ({ activeTabId, code }: { activeTabId: string; code: string }) =>
      useSourceNavigation({ editorRef: { current: editor }, tabs, activeTabId, code, openTab }),
    { initialProps: { activeTabId: "main", code: contents.main } },
  );
  const show = (tabId: string) => {
    shown = contents[tabId];
    hook.rerender({ activeTabId: tabId, code: contents[tabId] });
  };
  return { ...hook, editor, openTab, show };
}

describe("useSourceNavigation", () => {
  it("jumps to a bare line in the open file", () => {
    const { result, editor, openTab } = setup();
    act(() => result.current(12));
    expect(editor.goToLine).toHaveBeenCalledWith(12);
    expect(openTab).not.toHaveBeenCalled();
  });

  it("ignores lines before the first", () => {
    const { result, editor } = setup();
    act(() => result.current(0));
    act(() => result.current({ file: "sketch.ino", line: -1 }));
    expect(editor.goToLine).not.toHaveBeenCalled();
  });

  it("jumps directly when the location is in the open file", () => {
    const { result, editor, openTab } = setup();
    act(() => result.current({ file: "sketch.ino", line: 3 }));
    expect(editor.goToLine).toHaveBeenCalledWith(3);
    expect(openTab).not.toHaveBeenCalled();
  });

  it("opens the other file first and jumps once the editor shows its content", () => {
    const { result, editor, openTab, show, rerender } = setup();
    act(() => result.current({ file: "src/helper.h", line: 5 }));
    expect(openTab).toHaveBeenCalledWith("lib");
    expect(editor.goToLine).not.toHaveBeenCalled();

    // The tab is active, but the editor still shows the previous content.
    rerender({ activeTabId: "lib", code: contents.lib });
    expect(editor.goToLine).not.toHaveBeenCalled();

    show("lib");
    expect(editor.goToLine).toHaveBeenCalledWith(5);
    show("main");
    expect(editor.goToLine).toHaveBeenCalledOnce();
  });

  it("does nothing for a file that is not in the project", () => {
    const { result, editor, openTab } = setup();
    act(() => result.current({ file: "missing.h", line: 2 }));
    expect(editor.goToLine).not.toHaveBeenCalled();
    expect(openTab).not.toHaveBeenCalled();
  });
});
