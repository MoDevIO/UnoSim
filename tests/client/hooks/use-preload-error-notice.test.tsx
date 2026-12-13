import { afterEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import type { JSX } from "react";
import { Toaster } from "@/components/ui/toaster";
import { usePreloadErrorNotice } from "@/hooks/use-preload-error-notice";

function Host(): JSX.Element {
  usePreloadErrorNotice();
  return <Toaster />;
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("usePreloadErrorNotice", () => {
  it("shows a notice with a Reload action and does not reload by itself", async () => {
    const reload = vi.fn();
    vi.stubGlobal("location", { ...globalThis.location, reload });
    render(<Host />);

    const event = new Event("vite:preloadError", { cancelable: true });
    act(() => {
      globalThis.dispatchEvent(event);
    });

    expect(event.defaultPrevented).toBe(true);
    expect(await screen.findByText("A new version of UnoSim is available")).toBeInTheDocument();
    expect(screen.getByText("Download your files, then reload the page.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Reload" })).toBeInTheDocument();
    expect(reload).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
