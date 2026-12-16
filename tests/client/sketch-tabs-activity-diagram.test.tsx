import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { SketchTabs } from "@/components/features/sketch-tabs";

const tabs = [{ id: "1", name: "sketch.ino", content: "void setup() {}" }];
const base = { tabs, activeTabId: "1", modifiedTabId: null, onTabClick: vi.fn(), onTabClose: vi.fn(), onTabRename: vi.fn(), onTabAdd: vi.fn() };
afterEach(cleanup);

it("has no activity diagram button without a handler", () => {
  render(<SketchTabs {...base} />);
  expect(screen.queryByRole("button", { name: "Activity diagram" })).toBeNull();
});

it("shows the button and calls the handler on click", async () => {
  const onShow = vi.fn();
  render(<SketchTabs {...base} onShowActivityDiagram={onShow} />);
  await userEvent.click(screen.getByRole("button", { name: "Activity diagram" }));
  expect(onShow).toHaveBeenCalledTimes(1);
});

it("disables the button when asked to", () => {
  render(<SketchTabs {...base} onShowActivityDiagram={vi.fn()} activityDiagramDisabled />);
  expect(screen.getByRole("button", { name: "Activity diagram" })).toBeDisabled();
});

it("puts the button with the tools on the right: after the options menu, right before the examples", () => {
  render(<SketchTabs {...base} onShowActivityDiagram={vi.fn()} examplesMenu={<button type="button">Examples</button>} />);
  const options = screen.getByTitle("Options");
  const diagram = screen.getByRole("button", { name: "Activity diagram" });
  const examples = screen.getByRole("button", { name: "Examples" });
  expect(options.compareDocumentPosition(diagram) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  // One right-aligned group: the diagram button and the examples menu share it, in this order.
  expect(diagram.parentElement).toBe(examples.parentElement);
  expect(diagram.nextElementSibling).toBe(examples);
  expect(diagram.parentElement?.className).toContain("ml-auto");
});
