import { setLogLevel } from "@shared/logger";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ErrorBoundary } from "@/components/ui/error-boundary";

function Thrower({ error }: { readonly error: Error }): never {
  throw error;
}

// React 18 rethrows render errors in development as window "error" events, which jsdom prints.
const silenceRenderErrorEvent = (event: ErrorEvent) => event.preventDefault();

describe("ErrorBoundary", () => {
  beforeEach(() => {
    setLogLevel("WARN"); // the npm scripts pass a lowercase level, which silences the logger
    globalThis.addEventListener("error", silenceRenderErrorEvent);
  });

  afterEach(() => {
    globalThis.removeEventListener("error", silenceRenderErrorEvent);
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders its children while nothing throws", () => {
    render(
      <ErrorBoundary>
        <p>content</p>
      </ErrorBoundary>,
    );

    expect(screen.getByText("content")).not.toBeNull();
  });

  it("shows the fallback with the error message and logs the error", () => {
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});

    render(
      <ErrorBoundary>
        <Thrower error={new Error("render failed")} />
      </ErrorBoundary>,
    );

    expect(screen.getByRole("heading", { name: "Something went wrong" })).not.toBeNull();
    expect(screen.getByText("render failed")).not.toBeNull();
    expect(consoleError).toHaveBeenCalledWith(
      expect.stringContaining("[ErrorBoundary] Uncaught render error: render failed"),
    );
  });

  it("reloads the page from the fallback button", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reload = vi.fn();
    vi.stubGlobal("location", { ...globalThis.location, reload });

    render(
      <ErrorBoundary>
        <Thrower error={new Error("boom")} />
      </ErrorBoundary>,
    );
    await userEvent.setup().click(screen.getByRole("button", { name: "Reload page" }));

    expect(reload).toHaveBeenCalledTimes(1);
  });
});
