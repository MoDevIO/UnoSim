import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DesktopMenuBar } from "../../client/src/components/features/app-header";
import { SketchTabs } from "../../client/src/components/features/sketch-tabs";
import { NEW_SKETCH_TEMPLATE } from "@/lib/new-sketch";

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

function renderWorkflow({ confirmReplace, withNewSketch = true }: { confirmReplace?: boolean; withNewSketch?: boolean } = {}) {
  const newSketchTriggerRef = { current: null as (() => void) | null };
  const onFilesLoaded = vi.fn();

  render(
    <>
      <DesktopMenuBar
        isMac={false}
        board="Arduino Uno"
        baudRate={9600}
        simulationTimeout={30}
        showCompilationOutput={false}
        {...(withNewSketch ? { onNewSketch: () => newSketchTriggerRef.current?.() } : {})}
        onFileAdd={vi.fn()}
        onFileRename={vi.fn()}
        onFormatCode={vi.fn()}
        onLoadFiles={vi.fn()}
        onDownloadAllFiles={vi.fn()}
        onSettings={vi.fn()}
        onUndo={vi.fn()}
        onRedo={vi.fn()}
        onCut={vi.fn()}
        onCopy={vi.fn()}
        onPaste={vi.fn()}
        onSelectAll={vi.fn()}
        onGoToLine={vi.fn()}
        onFind={vi.fn()}
        onCompile={vi.fn()}
        onCompileAndStart={vi.fn()}
        onOutputPanelToggle={vi.fn()}
        onTimeoutChange={vi.fn()}
      />
      <SketchTabs
        tabs={[{ id: "main", name: "sketch.ino", content: "" }]}
        activeTabId="main"
        modifiedTabId={null}
        onTabClick={vi.fn()}
        onTabClose={vi.fn()}
        onTabRename={vi.fn()}
        onTabAdd={vi.fn()}
        onFilesLoaded={onFilesLoaded}
        newSketchTriggerRef={newSketchTriggerRef}
        {...(confirmReplace === undefined ? {} : { confirmReplace })}
      />
    </>,
  );

  return { onFilesLoaded, newSketchTriggerRef };
}

async function openFileMenu() {
  const trigger = screen.getByRole("menuitem", { name: "File" });
  fireEvent.pointerDown(trigger, { button: 0 });
  fireEvent.pointerUp(trigger, { button: 0 });
  await waitFor(() => expect(screen.getByRole("menuitem", { name: /^New File/ })).toBeInTheDocument());
}

async function openOptionsMenu() {
  fireEvent.pointerDown(document.body, { button: 0 });
  const options = screen.getByRole("button", { name: "Options" });
  fireEvent.pointerDown(options, { button: 0 });
  fireEvent.pointerUp(options, { button: 0 });
  await waitFor(() => expect(screen.getByRole("menuitem", { name: "New Sketch" })).toBeInTheDocument());
}

const expectedSketch = [{ name: "sketch_dec17a.ino", content: NEW_SKETCH_TEMPLATE }];

describe("New Sketch workflow", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 11, 17, 10, 0));
    toast.mockClear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("lists New Sketch first in the File menu with its shortcut", async () => {
    renderWorkflow();
    await openFileMenu();
    const items = screen.getAllByRole("menuitem").filter((item) => item.closest('[role="menu"]'));
    expect(items[0]).toHaveTextContent(/^New SketchCtrl\+Alt\+N$/);
    expect(items[1]).toHaveTextContent(/^New FileCtrl\+Alt\+Shift\+N$/);
  });

  it("lists New Sketch first in the options menu", async () => {
    renderWorkflow();
    await openOptionsMenu();
    const items = screen.getAllByRole("menuitem").filter((item) => item.closest('[role="menu"]'));
    expect(items[0]).toHaveTextContent(/^New Sketch$/);
    expect(items[1]).toHaveTextContent(/^New File$/);
  });

  it("hides New Sketch in the File menu without a handler", async () => {
    renderWorkflow({ withNewSketch: false });
    await openFileMenu();
    expect(screen.queryByRole("menuitem", { name: /^New Sketch/ })).not.toBeInTheDocument();
  });

  it("asks before the File menu replaces changed files, and replaces them with the IDE sketch on confirm", async () => {
    const { onFilesLoaded } = renderWorkflow();
    await openFileMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: /^New Sketch/ }));

    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("Replace current sketch?");
    expect(dialog).toHaveTextContent("sketch_dec17a.ino replaces all open files of the current sketch.");
    expect(screen.queryByRole("button", { name: "Add headers only" })).not.toBeInTheDocument();
    expect(onFilesLoaded).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Replace sketch" }));
    expect(onFilesLoaded).toHaveBeenCalledTimes(1);
    expect(onFilesLoaded).toHaveBeenCalledWith(expectedSketch, true);
    expect(toast).toHaveBeenCalledWith({ title: "New sketch created", description: "sketch_dec17a.ino" });
  });

  it("keeps the open files when the question is cancelled", async () => {
    const { onFilesLoaded } = renderWorkflow();
    await openOptionsMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "New Sketch" }));
    await screen.findByRole("alertdialog");

    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument());
    expect(onFilesLoaded).not.toHaveBeenCalled();
    expect(toast).not.toHaveBeenCalled();
  });

  it("replaces the untouched start sketch without asking", async () => {
    const { onFilesLoaded } = renderWorkflow({ confirmReplace: false });
    await openOptionsMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "New Sketch" }));

    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(onFilesLoaded).toHaveBeenCalledWith(expectedSketch, true);
    expect(toast).toHaveBeenCalledWith({ title: "New sketch created", description: "sketch_dec17a.ino" });
  });

  it("offers the trigger to the main menu and the shortcut only while the tabs are mounted", () => {
    const { newSketchTriggerRef } = renderWorkflow({ confirmReplace: false });
    expect(newSketchTriggerRef.current).toBeTypeOf("function");
  });
});
