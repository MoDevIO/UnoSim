import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { BoardLoadState } from "@/components/features/board-load-state";
import { fetchBoardSvg } from "@/lib/board-svg";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("board image loading", () => {
  it("rejects a 404 instead of treating the error page as the board", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("Not found", { status: 404 })));

    await expect(fetchBoardSvg("/ArduinoUno.svg")).rejects.toThrow("returned 404");
  });

  it("returns the SVG text of a successful response", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("<svg/>", { status: 200 })));

    await expect(fetchBoardSvg("/ArduinoUno.svg")).resolves.toBe("<svg/>");
  });

  it("shows the loading text while the images load", () => {
    render(<BoardLoadState failed={false} onRetry={vi.fn()} />);

    expect(screen.getByText("Loading Arduino Board...")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Retry" })).not.toBeInTheDocument();
  });

  it("shows the failure with a Retry button that calls back", () => {
    const onRetry = vi.fn();
    render(<BoardLoadState failed onRetry={onRetry} />);

    expect(screen.getByRole("alert")).toHaveTextContent("Board image could not be loaded");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
