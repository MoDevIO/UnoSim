import { act, render, screen, waitFor } from "@testing-library/react";
import { SerialMonitor } from "@/components/features/serial-monitor";
import { SerialMonitorView } from "@/components/simulator/serial-monitor-view";
import { describe, it, expect, vi, beforeEach } from "vitest";
import userEvent from "@testing-library/user-event";

describe("SerialMonitor UI", () => {
  const baseProps = {
    isConnected: true,
    isSimulationRunning: true,
    onSendMessage: vi.fn(),
    onClear: vi.fn(),
  };

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("displays the Serial frame and renders placeholder without output", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        autoScrollEnabled
        output={[]}
      />,
    );

    expect(screen.getByTestId("serial-output")).not.toBeNull();
    expect(await screen.findByText("Serial output will appear here...")).not.toBeNull();
  });

  it("hides the Serial frame when showMonitor=false is set", () => {
    render(<SerialMonitor {...baseProps} showMonitor={false} output={[]} />);

    expect(screen.queryByTestId("serial-output")).toBeNull();
  });

  it("displays received Serial text in the frame", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Hello World!", complete: true }]}
      />,
    );

    expect(await screen.findByText("Hello World!")).not.toBeNull();
  });

  it("renders multiple output lines", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[
          { text: "Line 1", complete: true },
          { text: "Line 2", complete: true },
          { text: "Line 3", complete: true },
        ]}
      />,
    );

    expect(await screen.findByText("Line 1")).not.toBeNull();
    expect(screen.getByText("Line 2")).not.toBeNull();
    expect(screen.getByText("Line 3")).not.toBeNull();
  });

  it("processes ANSI color codes and strips them", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "\x1b[31mRed Text\x1b[0m", complete: true }]}
      />,
    );

    expect(await screen.findByText("Red Text")).not.toBeNull();
  });

  it("shows ANSI colors as styled spans", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "ok \x1b[1;31mERROR\x1b[0m done", complete: true }]}
      />,
    );

    const error = await screen.findByText("ERROR");
    expect(error.tagName).toBe("SPAN");
    expect(error.style.color).toBe("var(--ansi-1)");
    expect(error.style.fontWeight).toBe("bold");
    expect(error.parentElement?.textContent).toBe("ok ERROR done");
  });

  it("processes clear screen ANSI code", async () => {
    const { rerender } = render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[
          { text: "Line 1", complete: true },
          { text: "Line 2", complete: true },
        ]}
      />,
    );

    expect(await screen.findByText("Line 1")).not.toBeNull();

    rerender(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[
          { text: "Line 1", complete: true },
          { text: "Line 2", complete: true },
          { text: "\x1b[2JCleared", complete: true },
        ]}
      />,
    );

    // Wait for effect to re-render before checking cleared state
    expect(await screen.findByText("Cleared")).not.toBeNull();
    expect(screen.queryByText("Line 1")).toBeNull();
    expect(screen.queryByText("Line 2")).toBeNull();
  });

  it("processes cursor home ANSI code", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[
          { text: "Line 1", complete: true },
          { text: "\x1b[2J\x1b[H", complete: true },
          { text: "After clear", complete: true },
        ]}
      />,
    );

    expect(screen.queryByText("Line 1")).toBeNull();
    expect(await screen.findByText("After clear")).not.toBeNull();
  });

  it("redraws in place when frames start with cursor home", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[
          { text: "\x1b[2J\x1b[Hframe 1", complete: true },
          { text: "", complete: true },
          { text: "end 1", complete: true },
          { text: "\x1b[Hframe 2", complete: true },
          { text: "", complete: true },
          { text: "end 2", complete: true },
          { text: "", complete: false },
        ]}
      />,
    );

    expect(await screen.findByText("frame 2")).not.toBeNull();
    expect(screen.queryByText("frame 1")).toBeNull();
    // The empty line of the frame stays visible with the height of a text line.
    const rows = screen.getByTestId("serial-output").querySelectorAll("div.whitespace-pre");
    expect([...rows].map((row) => row.textContent)).toEqual(["frame 2", "", "end 2"]);
    expect((rows[1] as HTMLElement).style.minHeight).toBe("var(--lh-code-base)");
  });

  it("expands tab characters to 4 spaces", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "A\tB", complete: true }]}
      />,
    );

    const output = screen.getByTestId("serial-output");
    await waitFor(() => expect(output.textContent).toContain("A    B"));
  });

  it("strips bell character without visible marker", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Bell\x07End", complete: true }]}
      />,
    );

    expect(await screen.findByText("BellEnd")).not.toBeNull();
  });

  it("rings the bell once per bell character, also when it arrives inside a growing line", async () => {
    const rings = vi.fn();
    class FakeAudioContext {
      state = "running";
      currentTime = 0;
      destination = {};
      createOscillator() {
        rings();
        return { type: "", frequency: { value: 0 }, connect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null };
      }
      createGain() {
        return { gain: { value: 0, setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() }, connect: vi.fn() };
      }
      resume() {
        return Promise.resolve();
      }
      close() {
        return Promise.resolve();
      }
    }
    vi.stubGlobal("AudioContext", FakeAudioContext);
    try {
      const props = { ...baseProps, showMonitor: true };
      const { rerender } = render(<SerialMonitor {...props} output={[{ text: "first", complete: false }]} />);
      expect(rings).not.toHaveBeenCalled();

      // The bell arrives inside the line that is already shown.
      rerender(<SerialMonitor {...props} output={[{ text: "first\x07", complete: false }]} />);
      expect(rings).toHaveBeenCalledTimes(1);

      // The same line grows: the old bell must not ring again.
      rerender(<SerialMonitor {...props} output={[{ text: "first\x07 more", complete: false }]} />);
      expect(rings).toHaveBeenCalledTimes(1);

      // A bell in a new line rings.
      rerender(
        <SerialMonitor
          {...props}
          output={[
            { text: "first\x07 more", complete: true },
            { text: "\x07", complete: false },
          ]}
        />,
      );
      expect(rings).toHaveBeenCalledTimes(2);
      // The scroll area reads its size from a MutationObserver callback, which runs after the last render.
      await act(async () => {});
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("normalizes form feed to newline", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Line1\fLine2", complete: true }]}
      />,
    );

    const output = screen.getByTestId("serial-output");
    await waitFor(() => {
      expect(output.textContent).toContain("Line1");
      expect(output.textContent).toContain("Line2");
    });
  });

  it("normalizes vertical tab to newline", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Line1\vLine2", complete: true }]}
      />,
    );

    const output = screen.getByTestId("serial-output");
    await waitFor(() => {
      expect(output.textContent).toContain("Line1");
      expect(output.textContent).toContain("Line2");
    });
  });

  it("handles carriage return within same line", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Hello\rWorld", complete: true }]}
      />,
    );

    expect(await screen.findByText("World")).not.toBeNull();
    expect(screen.queryByText("Hello")).toBeNull();
  });

  it("processes CSI clear line code", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "Text\x1b[KAfter", complete: true }]}
      />,
    );

    expect(await screen.findByText("TextAfter")).not.toBeNull();
  });

  it("handles backspace within same chunk", async () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[{ text: "ABC\b\bXY", complete: true }]}
      />,
    );

    expect(await screen.findByText("AXY")).not.toBeNull();
  });

  it("disables autoscroll when autoScrollEnabled is false", () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        autoScrollEnabled={false}
        output={[{ text: "Test", complete: true }]}
      />,
    );

    const output = screen.getByTestId("serial-output");
    expect(output).not.toBeNull();
    // AutoScroll is disabled, scrollTop should remain 0
    expect(output.scrollTop).toBe(0);
  });

  it("renders with default prop values", () => {
    render(
      <SerialMonitor
        isConnected={true}
        isSimulationRunning={false}
        onSendMessage={vi.fn()}
        onClear={vi.fn()}
        output={[]}
      />,
    );

    expect(screen.getByTestId("serial-output")).not.toBeNull();
  });

  it("renders serial-monitor container with testid", () => {
    render(
      <SerialMonitor
        {...baseProps}
        showMonitor
        output={[]}
      />,
    );

    expect(screen.getByTestId("serial-monitor")).not.toBeNull();
  });

  it("keeps the serial header clear action neutral while preserving its behavior", async () => {
    const user = userEvent.setup();
    const handleClearSerialOutput = vi.fn();

    render(
      <SerialMonitorView
        renderedSerialOutput={[]}
        serialOutput={[]}
        isConnected
        simulationStatus="idle"
        handleSerialSend={vi.fn()}
        handleClearSerialOutput={handleClearSerialOutput}
        showSerialMonitor
        showSerialPlotter={false}
        serialViewMode="monitor"
        cycleSerialViewMode={vi.fn()}
        autoScrollEnabled
        setAutoScrollEnabled={vi.fn()}
        serialInputValue=""
        setSerialInputValue={vi.fn()}
        handleSerialInputSend={vi.fn()}
        debugMode={false}
        telemetryData={{ last: null }}
        baudRate={9600}
      />,
    );

    const clearButton = screen.getByTestId("button-clear-serial");
    expect(clearButton).toHaveAttribute("aria-label", "Clear serial output");
    expect(clearButton).toHaveClass("bg-transparent");
    expect(clearButton).not.toHaveClass("border-destructive", "border-border/70");
    // Clearing is neutral (style guide, rule 1): the icon has the toolbar's color, not red.
    expect(clearButton.querySelector("svg")?.getAttribute("class") ?? "").not.toMatch(/\b(?:text-red-|text-destructive|text-status-error)/);

    await user.click(clearButton);
    expect(handleClearSerialOutput).toHaveBeenCalledTimes(1);
  });

  it("sends the typed text once when Enter is pressed", async () => {
    const user = userEvent.setup();
    const handleSerialSend = vi.fn();
    const handleSerialInputSend = vi.fn();

    render(
      <SerialMonitorView
        renderedSerialOutput={[]}
        serialOutput={[]}
        isConnected
        simulationStatus="running"
        handleSerialSend={handleSerialSend}
        handleClearSerialOutput={vi.fn()}
        showSerialMonitor
        showSerialPlotter={false}
        serialViewMode="monitor"
        cycleSerialViewMode={vi.fn()}
        autoScrollEnabled
        setAutoScrollEnabled={vi.fn()}
        serialInputValue="ABC"
        setSerialInputValue={vi.fn()}
        handleSerialInputSend={handleSerialInputSend}
        debugMode={false}
        telemetryData={{ last: null }}
        baudRate={9600}
      />,
    );

    await user.type(screen.getByPlaceholderText("Send to Arduino..."), "{Enter}");

    expect(handleSerialInputSend).toHaveBeenCalledTimes(1);
    expect(handleSerialInputSend).toHaveBeenCalledWith("\n");
    expect(handleSerialSend).not.toHaveBeenCalled();
  });

  it("sends the line ending chosen in the settings", async () => {
    const user = userEvent.setup();
    const handleSerialInputSend = vi.fn();
    const monitor = (
      <SerialMonitorView
        renderedSerialOutput={[]}
        serialOutput={[]}
        isConnected
        simulationStatus="running"
        handleSerialSend={vi.fn()}
        handleClearSerialOutput={vi.fn()}
        showSerialMonitor
        showSerialPlotter={false}
        serialViewMode="monitor"
        cycleSerialViewMode={vi.fn()}
        autoScrollEnabled
        setAutoScrollEnabled={vi.fn()}
        serialInputValue="ABC"
        setSerialInputValue={vi.fn()}
        handleSerialInputSend={handleSerialInputSend}
        debugMode={false}
        telemetryData={{ last: null }}
        baudRate={9600}
      />
    );
    render(monitor);
    const input = screen.getByPlaceholderText("Send to Arduino...");

    try {
      for (const [id, suffix] of [["none", ""], ["cr", "\r"], ["crlf", "\r\n"]]) {
        globalThis.localStorage.setItem("unoSerialLineEnding", id);
        await user.type(input, "{Enter}");
        expect(handleSerialInputSend).toHaveBeenLastCalledWith(suffix);
      }
    } finally {
      globalThis.localStorage.removeItem("unoSerialLineEnding");
    }
  });

  it("uses the shared icon-only toolbar actions for serial controls", () => {
    render(
      <SerialMonitorView
        renderedSerialOutput={[]}
        serialOutput={[]}
        isConnected
        simulationStatus="idle"
        handleSerialSend={vi.fn()}
        handleClearSerialOutput={vi.fn()}
        showSerialMonitor
        showSerialPlotter={false}
        serialViewMode="monitor"
        cycleSerialViewMode={vi.fn()}
        autoScrollEnabled
        setAutoScrollEnabled={vi.fn()}
        serialInputValue=""
        setSerialInputValue={vi.fn()}
        handleSerialInputSend={vi.fn()}
        debugMode={false}
        telemetryData={{ last: null }}
        baudRate={9600}
      />,
    );

    for (const label of ["Monitor only", "Autoscroll on", "Clear serial output"]) {
      const button = screen.getByRole("button", { name: label });
      expect(button).toHaveClass("bg-transparent", "h-[var(--ui-button-height)]", "w-[var(--ui-button-height)]");
      expect(button).not.toHaveClass("border-border/70");
    }
  });
});
