import { useCallback, useRef, useState, type RefObject } from "react";
import { focusReturnTarget } from "@/lib/focus-return";

/**
 * Open state of the Libraries dialog and where the focus goes when it closes: back to the control
 * that opened it, or into the editor after "Include".
 */
export function useLibrariesDialog(editorRef: RefObject<{ focus?: () => void } | null>) {
  const [open, setOpen] = useState(false);
  const focusReturn = useRef<{ invoker: HTMLElement | null; toEditor: boolean }>({ invoker: null, toEditor: false });

  const openDialog = useCallback(() => {
    focusReturn.current = { invoker: focusReturnTarget(document.activeElement), toEditor: false };
    setOpen(true);
  }, []);

  /** "Include" closes the dialog and hands the focus to the editor. */
  const closeAfterInclude = useCallback(() => {
    focusReturn.current.toEditor = true;
    setOpen(false);
  }, []);

  /** The dialog's `onCloseAutoFocus`. */
  const returnFocus = useCallback((event: Event) => {
    event.preventDefault();
    const { invoker, toEditor } = focusReturn.current;
    if (!toEditor && invoker?.isConnected) invoker.focus();
    else editorRef.current?.focus?.();
  }, [editorRef]);

  return { open, setOpen, openDialog, closeAfterInclude, returnFocus } as const;
}
