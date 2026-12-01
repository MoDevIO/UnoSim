import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useLibrariesDialog } from "../../../client/src/hooks/use-libraries-dialog";

function closeEvent() {
  return { preventDefault: vi.fn() } as unknown as Event & { preventDefault: ReturnType<typeof vi.fn> };
}

describe("useLibrariesDialog", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  function setup() {
    const editor = { focus: vi.fn() };
    const invoker = document.createElement("button");
    document.body.append(invoker);
    invoker.focus();
    const { result } = renderHook(() => useLibrariesDialog({ current: editor }));
    return { editor, invoker, result };
  }

  it("returns the focus to the control that opened the dialog", () => {
    const { editor, invoker, result } = setup();
    act(() => result.current.openDialog());
    expect(result.current.open).toBe(true);

    invoker.blur();
    act(() => result.current.setOpen(false));
    const event = closeEvent();
    result.current.returnFocus(event);

    expect(event.preventDefault).toHaveBeenCalled();
    expect(document.activeElement).toBe(invoker);
    expect(editor.focus).not.toHaveBeenCalled();
  });

  it("hands the focus to the editor after Include", () => {
    const { editor, result } = setup();
    act(() => result.current.openDialog());
    act(() => result.current.closeAfterInclude());
    expect(result.current.open).toBe(false);

    result.current.returnFocus(closeEvent());
    expect(editor.focus).toHaveBeenCalledOnce();
  });

  it("falls back to the editor when the opening control is gone", () => {
    const { editor, invoker, result } = setup();
    act(() => result.current.openDialog());
    invoker.remove();

    result.current.returnFocus(closeEvent());
    expect(editor.focus).toHaveBeenCalledOnce();
  });
});
