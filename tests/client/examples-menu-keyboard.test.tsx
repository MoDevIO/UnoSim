import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamplesMenuPanel } from "../../client/src/components/features/examples-menu-panel";
import { setExternalExamplesOverride } from "../../client/src/lib/external-examples";

/** Cmd/Ctrl+E and the arrow keys of the open examples menu. */

vi.mock("@/components/ui/dropdown-menu", async () => {
  const React = await import("react");
  const Context = React.createContext({ open: false, setOpen: (_open: boolean) => undefined });
  return {
    DropdownMenu: ({ open, onOpenChange, children }: any) => <Context.Provider value={{ open, setOpen: onOpenChange }}>{children}</Context.Provider>,
    DropdownMenuTrigger: ({ children }: any) => { const { open, setOpen } = React.useContext(Context); return React.cloneElement(children, { onClick: () => setOpen(!open) }); },
    DropdownMenuContent: ({ children, ...props }: any) => React.useContext(Context).open ? <div data-testid="menu-content" {...props}>{children}</div> : null,
  };
});
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast: vi.fn() }) }));

const local = { id: "builtin-blink", title: "Blink", category: "Basics", source: "builtin", main: "01-blink.ino", files: [{ name: "01-blink.ino", path: "01-blink.ino" }] };
const source = { selection: "default", mode: "builtin", repository: null, ref: null, revision: null, status: "builtin", stale: false };
const catalog = () => new Response(JSON.stringify({ schemaVersion: 1, source, examples: [local] }));

function serveCatalog() {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
    const url = String(input);
    if (url.endsWith("/builtin/catalog")) return catalog();
    return new Response(JSON.stringify({ schemaVersion: 1, source: { ...source, mode: "repository-ref", status: "remote" }, examples: [] }));
  });
}

// jsdom lays nothing out; the menu only navigates over entries that have a size.
function giveElementsASize() {
  return vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(100);
}

const press = (key: string) => act(() => { fireEvent.keyDown(document, { key }); });

afterEach(() => { cleanup(); vi.restoreAllMocks(); setExternalExamplesOverride(null); });

describe("the examples menu shortcut", () => {
  it("opens and closes the menu on Ctrl+E and keeps the key from the page", async () => {
    serveCatalog();
    render(<ExamplesMenuPanel onLoadExample={vi.fn()} />);
    expect(screen.queryByTestId("menu-content")).not.toBeInTheDocument();

    const event = new KeyboardEvent("keydown", { code: "KeyE", ctrlKey: true, metaKey: true, bubbles: true, cancelable: true });
    act(() => { document.dispatchEvent(event); });
    expect(event.defaultPrevented).toBe(true);
    expect(await screen.findByTestId("menu-content")).toBeInTheDocument();

    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", ctrlKey: true, metaKey: true, bubbles: true, cancelable: true })); });
    await waitFor(() => expect(screen.queryByTestId("menu-content")).not.toBeInTheDocument());
  });

  it("ignores the key with Shift and does nothing without a server connection", () => {
    serveCatalog();
    const { unmount } = render(<ExamplesMenuPanel onLoadExample={vi.fn()} />);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", ctrlKey: true, metaKey: true, shiftKey: true, bubbles: true })); });
    expect(screen.queryByTestId("menu-content")).not.toBeInTheDocument();
    unmount();

    render(<ExamplesMenuPanel onLoadExample={vi.fn()} capabilities={{ canUseServerExamples: false } as never} />);
    act(() => { document.dispatchEvent(new KeyboardEvent("keydown", { code: "KeyE", ctrlKey: true, metaKey: true, bubbles: true })); });
    expect(screen.queryByTestId("menu-content")).not.toBeInTheDocument();
  });
});

describe("keyboard navigation of the open menu", () => {
  it("focuses the first entry, moves with the arrow keys around the list, toggles an entry with Enter and closes with Escape", async () => {
    giveElementsASize();
    serveCatalog();
    render(<ExamplesMenuPanel onLoadExample={vi.fn()} initiallyOpen />);
    const builtIn = await screen.findByRole("button", { name: "Built-in" });
    const focused = () => [...document.querySelectorAll<HTMLElement>('[data-keyboard-focused="true"]')];

    await waitFor(() => expect(focused()).toHaveLength(1));
    expect(focused()[0]).toBe(builtIn);

    // Down moves on (to the next entry, or round to the first one), up goes back.
    press("ArrowDown");
    const afterDown = focused();
    expect(afterDown).toHaveLength(1);
    press("ArrowUp");
    expect(focused()).toHaveLength(1);
    expect(focused()[0]).toBe(builtIn);
    press("ArrowUp");
    expect(focused()).toHaveLength(1);

    // Enter activates the focused entry: the built-in group opens or closes.
    press("ArrowDown");
    const entries = [...document.querySelectorAll<HTMLElement>('[data-role="example-source"]')];
    expect(entries.length).toBeGreaterThan(0);
    act(() => { entries[0]!.focus(); fireEvent.mouseMove(entries[0]!); });
    expect(focused()).toHaveLength(0);
    const categoryShown = () => (document.querySelector('[data-source="builtin"] svg')?.getAttribute("class") ?? "").includes("rotate-90");
    const before = categoryShown();
    press("Enter");
    await waitFor(() => expect(categoryShown()).toBe(!before));

    press("Escape");
    await waitFor(() => expect(screen.queryByTestId("menu-content")).not.toBeInTheDocument());
  });
});
