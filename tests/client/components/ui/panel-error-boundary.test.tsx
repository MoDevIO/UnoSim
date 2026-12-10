import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";

let shouldThrow = true;

function Flaky(): JSX.Element {
  if (shouldThrow) throw new Error("panel failed");
  return <p>panel content</p>;
}

// React 18 rethrows render errors in development as window "error" events, which jsdom prints.
const silenceRenderErrorEvent = (event: ErrorEvent) => event.preventDefault();

describe("PanelErrorBoundary", () => {
  beforeEach(() => {
    shouldThrow = true;
    globalThis.addEventListener("error", silenceRenderErrorEvent);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });

  afterEach(() => {
    globalThis.removeEventListener("error", silenceRenderErrorEvent);
    vi.restoreAllMocks();
  });

  it("shows the fallback for a throwing panel and keeps its siblings", () => {
    render(
      <div>
        <p>sibling</p>
        <PanelErrorBoundary name="test panel">
          <Flaky />
        </PanelErrorBoundary>
      </div>,
    );

    expect(screen.getByRole("alert")).toHaveTextContent("This panel stopped working.");
    expect(screen.getByText("sibling")).toBeInTheDocument();
    expect(screen.queryByText("panel content")).not.toBeInTheDocument();
  });

  it("renders the panel again on Retry", async () => {
    render(
      <PanelErrorBoundary name="test panel">
        <Flaky />
      </PanelErrorBoundary>,
    );
    shouldThrow = false;

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(screen.getByText("panel content")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("shows a given fallback instead of the message", () => {
    render(
      <PanelErrorBoundary name="test panel" fallback={null}>
        <Flaky />
      </PanelErrorBoundary>,
    );

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
