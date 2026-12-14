import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamplesMenu } from "@/components/features/examples-menu";

/** The menu's code is a chunk of its own: the header button is there at once and keeps its place while it loads. */

const gate = vi.hoisted(() => {
  let release!: () => void;
  const loaded = new Promise<void>((resolve) => { release = resolve; });
  return { loaded, release, opened: [] as boolean[] };
});

vi.mock("@/components/features/examples-menu-panel", async () => {
  await gate.loaded;
  return {
    ExamplesMenuPanel: ({ initiallyOpen }: { initiallyOpen?: boolean }) => {
      gate.opened.push(Boolean(initiallyOpen));
      return <div data-testid="panel-loaded">{initiallyOpen ? "open" : "closed"}</div>;
    },
  };
});

afterEach(() => { gate.opened.length = 0; });

describe("ExamplesMenu loading", () => {
  it("shows the button first, keeps it while the panel loads, then opens the loaded panel", async () => {
    render(<ExamplesMenu onLoadExample={vi.fn()} />);
    const button = screen.getByRole("button", { name: "Examples" });
    expect(button).toBeEnabled();
    expect(screen.queryByTestId("panel-loaded")).not.toBeInTheDocument();

    fireEvent.click(button);

    // The chunk is not there yet: the same button stays, nothing else appears.
    expect(screen.getByRole("button", { name: "Examples" })).toBeInTheDocument();
    expect(screen.queryByTestId("panel-loaded")).not.toBeInTheDocument();

    gate.release();
    expect(await screen.findByTestId("panel-loaded")).toHaveTextContent("open");
  });

  it("loads the panel and opens it on Cmd/Ctrl+E before any click", async () => {
    gate.release();
    render(<ExamplesMenu onLoadExample={vi.fn()} />);

    fireEvent.keyDown(document, { code: "KeyE", metaKey: true, ctrlKey: true });

    await waitFor(() => expect(screen.getByTestId("panel-loaded")).toHaveTextContent("open"));
  });

  it("keeps the shortcut and the button off without a server connection", () => {
    render(<ExamplesMenu onLoadExample={vi.fn()} capabilities={{ canUseServerExamples: false } as never} />);

    expect(screen.getByRole("button", { name: "Examples" })).toBeDisabled();
    fireEvent.keyDown(document, { code: "KeyE", metaKey: true, ctrlKey: true });
    expect(screen.queryByTestId("panel-loaded")).not.toBeInTheDocument();
  });
});
