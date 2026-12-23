import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { SketchTabs } from "@/components/features/sketch-tabs";

const TABS = [
  { id: "main", name: "sketch.ino", content: "" },
  { id: "motor", name: "motor.h", content: "" },
];

function renderTabs(extra: Partial<React.ComponentProps<typeof SketchTabs>> = {}) {
  const handlers = { onTabClick: vi.fn(), onTabClose: vi.fn(), onTabRename: vi.fn(), onTabAdd: vi.fn() };
  const { container } = render(
    <SketchTabs tabs={TABS} activeTabId="motor" modifiedTabId={null} {...handlers} {...extra} />,
  );
  const fileInput = container.querySelector<HTMLInputElement>('input[type="file"]')!;
  return { ...handlers, fileInput };
}

async function openOptions(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByTitle("Options"));
  await screen.findByRole("menuitem", { name: "New File" });
}

const menuLabels = () => screen.getAllByRole("menuitem").map((item) => item.textContent?.trim());

describe("SketchTabs options menu", () => {
  it("shows every entry in a fixed order when all handlers are given", async () => {
    const user = userEvent.setup();
    renderTabs({ onFilesLoaded: vi.fn(), onFormatCode: vi.fn(), onOpenLibraries: vi.fn() });
    await openOptions(user);

    expect(menuLabels()).toEqual([
      "New Sketch", "New File", "Format Code", "Rename", "Delete File", "Load Files", "Save All Files", "Libraries (0)",
    ]);
  });

  it("offers neither Rename nor Delete File without an active tab", async () => {
    const user = userEvent.setup();
    renderTabs({ activeTabId: null });
    await openOptions(user);

    expect(menuLabels()).toEqual(["New File", "Load Files", "Save All Files"]);
  });

  it("does not offer to delete the main sketch", async () => {
    const user = userEvent.setup();
    renderTabs({ activeTabId: "main" });
    await openOptions(user);

    expect(menuLabels()).toEqual(["New File", "Rename", "Load Files", "Save All Files"]);
  });

  it("calls the handlers of New File and Format Code", async () => {
    const user = userEvent.setup();
    const onFormatCode = vi.fn();
    const { onTabAdd } = renderTabs({ onFormatCode });
    await openOptions(user);
    await user.click(screen.getByRole("menuitem", { name: "New File" }));
    expect(onTabAdd).toHaveBeenCalledOnce();

    await openOptions(user);
    await user.click(screen.getByRole("menuitem", { name: "Format Code" }));
    expect(onFormatCode).toHaveBeenCalledOnce();
  });

  it("deletes the active file only after the confirmation", async () => {
    const user = userEvent.setup();
    const { onTabClose } = renderTabs();
    await openOptions(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete File" }));
    expect(await screen.findByRole("alertdialog")).toHaveTextContent('delete "motor.h"?');
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onTabClose).not.toHaveBeenCalled();

    await openOptions(user);
    await user.click(screen.getByRole("menuitem", { name: "Delete File" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(onTabClose).toHaveBeenCalledExactlyOnceWith("motor");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
  });
});

describe("SketchTabs rename in the tab", () => {
  it("starts with a double click, keeps the extension and saves on Enter", () => {
    const { onTabRename } = renderTabs();
    fireEvent.doubleClick(screen.getByRole("button", { name: "motor.h" }));
    const input = screen.getByDisplayValue("motor");
    expect(input).toHaveFocus();

    fireEvent.change(input, { target: { value: " servo " } });
    fireEvent.keyDown(input, { key: "Enter" });

    expect(onTabRename).toHaveBeenCalledExactlyOnceWith("motor", "servo.h");
    expect(screen.queryByDisplayValue("servo")).toBeNull();
  });

  it("starts with F2 and does not double an extension the user typed", () => {
    const { onTabRename } = renderTabs();
    fireEvent.keyDown(screen.getByRole("button", { name: "motor.h" }), { key: "F2" });
    const input = screen.getByDisplayValue("motor");
    fireEvent.change(input, { target: { value: "servo.h" } });
    fireEvent.blur(input);

    expect(onTabRename).toHaveBeenCalledExactlyOnceWith("motor", "servo.h");
  });

  it.each([
    ["Escape", "servo", "Escape"],
    ["an empty name", "  ", "Enter"],
  ])("changes nothing on %s", (_case, value, key) => {
    const { onTabRename } = renderTabs();
    fireEvent.doubleClick(screen.getByRole("button", { name: "motor.h" }));
    const input = screen.getByDisplayValue("motor");
    fireEvent.change(input, { target: { value } });
    fireEvent.keyDown(input, { key });

    expect(onTabRename).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "motor.h" })).toBeInTheDocument();
  });
});

describe("SketchTabs replace question", () => {
  const sketch = new File(["void setup() {}"], "blink.ino");
  const header = (name: string) => new File(["#pragma once"], name);

  it("names one header, or all of them, that can be added instead", async () => {
    const { fileInput } = renderTabs({ onFilesLoaded: vi.fn() });
    fireEvent.change(fileInput, { target: { files: [sketch, header("a.h")] } });
    const dialog = await screen.findByRole("alertdialog");
    expect(dialog).toHaveTextContent("blink.ino replaces all open files");
    expect(dialog).toHaveTextContent("only the header file a.h to the current sketch");
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    fireEvent.change(fileInput, { target: { files: [sketch, header("a.h"), header("b.h")] } });
    expect(await screen.findByRole("alertdialog")).toHaveTextContent("only the header files a.h, b.h to the current sketch");
  });

  it("offers no header button for a sketch alone", async () => {
    const onFilesLoaded = vi.fn();
    const { fileInput } = renderTabs({ onFilesLoaded });
    fireEvent.change(fileInput, { target: { files: [sketch] } });
    await screen.findByRole("alertdialog");
    expect(screen.queryByRole("button", { name: "Add headers only" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Replace sketch" }));
    expect(onFilesLoaded).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ name: "blink.ino" })], true);
  });

  it("adds header files without asking", async () => {
    const onFilesLoaded = vi.fn();
    const { fileInput } = renderTabs({ onFilesLoaded });
    fireEvent.change(fileInput, { target: { files: [header("a.h")] } });

    await waitFor(() => expect(onFilesLoaded).toHaveBeenCalledExactlyOnceWith([expect.objectContaining({ name: "a.h" })], false));
    expect(screen.queryByRole("alertdialog")).toBeNull();
  });
});
