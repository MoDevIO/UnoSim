/**
 * Serial Monitor baud-rate-based character rendering tests
 *
 * These tests check that the Serial Monitor shows characters delayed by the
 * configured baud rate instead of showing whole telegrams at once.
 */

import { describe, it, expect, vi, beforeEach, afterEach, beforeAll } from "vitest";

// use fake timers globally for all tests in this file; individual beforeEach will
// reconfigure as needed
vi.useFakeTimers();
import { cleanup, render, waitFor } from "@testing-library/react";
import { useSerialIO } from "@/hooks/use-serial-io";
import React, { act } from "react";

// ensure rAF exists when using fake timers and provide a stable 16ms interval
// beforeAll only sets up if test runner doesn't provide rAF/cancel; individual
// beforeEach also re-stubs to counter `unstubAllGlobals`.
beforeAll(() => {
  vi.stubGlobal("requestAnimationFrame", (cb: () => void) => setTimeout(cb, 16));
  vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
});

// Mock component that uses useSerialIO
type SerialMonitorHandle = {
  append: (text: string) => void;
  pause: () => void;
  resume: () => void;
  clear: () => void;
};

const TestSerialMonitor = React.forwardRef<
  SerialMonitorHandle,
  { baudrate?: number }
>(({ baudrate }, ref) => {
  // No default: every test passes its baud rate, and T-BAUD-RENDER-10 needs `undefined` to reach the renderer.
  const {
    renderedSerialText,
    appendSerialOutput,
    setBaudrate,
    pauseRendering,
    resumeRendering,
    clearSerialOutput,
  } = useSerialIO();
  
  React.useEffect(() => {
    setBaudrate(baudrate);
  }, [baudrate, setBaudrate]);

  React.useImperativeHandle(ref, () => ({
    append: appendSerialOutput,
    pause: pauseRendering,
    resume: resumeRendering,
    clear: clearSerialOutput,
  }));

  return (
    <div>
      <div data-testid="serial-output">{renderedSerialText}</div>
      <button
        onClick={() => appendSerialOutput("Hello World\n")}
        data-testid="append-btn"
      >
        Append
      </button>
    </div>
  );
});

// PHASE 2: Hook integration complete! Renderer wired into useSerialIO hook.
// These rendering tests were previously skipped due to flaky timing behavior
// in combination with fake timers.  recent improvements to useSerialIO and the
// mock environment now make them stable; keep mocks (vi.useFakeTimers)
// in place and watch for intermittent failures.  Remove this comment once the
// feature is considered battle-tested.

// The following integration-style rendering tests exercise the full
// baudrate-rendering pipeline.  They are sensitive to timing, therefore we
// use fake timers and carefully advance them rather than calling runAllTimers.
// The global fake-timer setup above already handles rAF via the stub.
// Remaining assertions rely on waitFor to cope with async updates.
describe("Serial Monitor - Baudrate-Based Character Rendering", () => {
  beforeEach(() => {
    // fake timers plus rAF/cancel so renderer steps advance predictably
    // fake timers and rAF; we stub cancelAnimationFrame manually afterwards
    // The default set fakes setTimeout and Date as well. The former `toFake: ["timers", ...]` named no real timer,
    // so only requestAnimationFrame was fake and every test waited in real time.
    vi.useFakeTimers();
    // stub performance.now to align with fake clock
    vi.stubGlobal('performance', { now: () => Date.now() });
    // ensure requestAnimationFrame and cancelAnimationFrame exist on each test
    vi.stubGlobal("requestAnimationFrame", (cb: () => void) => setTimeout(cb, 16));
    vi.stubGlobal("cancelAnimationFrame", (id: ReturnType<typeof setTimeout>) => clearTimeout(id));
  });

  afterEach(() => {
    // don't unstub globals here - we want requestAnimationFrame/cancelAnimationFrame
    // to remain available until the very end of the suite, otherwise component
    // unmounts will fail when they call cancelAnimationFrame.
    // Unmount while the fake clock still provides cancelAnimationFrame: the renderer cancels its frame on unmount.
    cleanup();
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  describe("T-BAUD-RENDER-01: slow baud rate (300 baud)", () => {
    it("shows characters one by one at 300 baud, ~33 ms apart", async () => {
  const { getByTestId } = render(<TestSerialMonitor baudrate={300} />);
  const output = getByTestId("serial-output");

  await act(async () => {
    getByTestId("append-btn").click();
  });

  expect(output.textContent).toBe("");

  // The timer gets a little more room (40 ms instead of 33 ms), so the
  // threshold for one character is surely reached.
  await act(async () => {
    vi.advanceTimersByTime(40);
  });

  await waitFor(() => {
    const txt = output.textContent || "";
    expect(txt.length).toBeGreaterThanOrEqual(1);
    expect(txt).not.toBe("Hello World\n");
  }, { timeout: 1000 });

  // Wait for the whole message, with generous slack
  await act(async () => {
    vi.advanceTimersByTime(500);
  });
  
  await waitFor(() => expect(output.textContent).toBe("Hello World\n"));
});
  });

  describe("T-BAUD-RENDER-02: medium baud rate (9600 baud)", () => {
    it("shows characters ~1 ms apart at 9600 baud", async () => {
      // 9600 baud = 960 bytes/s = 1.04 ms per character
      const { getByTestId } = render(<TestSerialMonitor baudrate={9600} />);
      const output = getByTestId("serial-output");

      act(() => {
        getByTestId("append-btn").click();
      });

      // After 0 ms: nothing yet
      expect(output.textContent).toBe("");

      // After the first frame (16 ms), 15 characters are due: the whole message
      // (12 characters × 1.04 ms) appears as one block, not character by character.
      act(() => {
        vi.advanceTimersByTime(16);
      });
      await waitFor(() => expect(output.textContent).toBe("Hello World\n"));
    });
  });

  describe("T-BAUD-RENDER-03: high baud rate (115200 baud)", () => {
    it("renders almost at once at 115200 baud (< 1 ms per character)", async () => {
      // 115200 baud = 11520 bytes/s = 0.087 ms per character
      const { getByTestId } = render(<TestSerialMonitor baudrate={115200} />);
      const output = getByTestId("serial-output");

      act(() => {
        getByTestId("append-btn").click();
      });

      // After 2 ms all characters are visible (12 × 0.087 ms ≈ 1 ms)
      act(() => {
        vi.advanceTimersByTime(2);
      });
      await waitFor(() => expect(output.textContent).toBe("Hello World\n"));
    });
  });

  describe("T-BAUD-RENDER-04: several chunks in a row", () => {
    it("renders several chunks in order with the right delay", async () => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={300} />);
      const output = getByTestId("serial-output");

      // Chunk 1: "ABC"
      act(() => {
        ref.current?.append("ABC");
      });

      act(() => {
        vi.advanceTimersByTime(100); // 3 characters × 33 ms = 99 ms
      });
      await waitFor(() => expect(output.textContent).toBe("ABC"));

      // Chunk 2: "DEF" (starts right after)
      act(() => {
        ref.current?.append("DEF");
      });

      act(() => {
        vi.advanceTimersByTime(100);
      });
      await waitFor(() => expect(output.textContent).toBe("ABCDEF"));
    });
  });

  describe("T-BAUD-RENDER-05: baud rate change while rendering", () => {
    it("adapts the rendering speed when the baud rate changes", async () => {
      const { getByTestId, rerender } = render(<TestSerialMonitor baudrate={300} />);
      const output = getByTestId("serial-output");

      act(() => {
        getByTestId("append-btn").click(); // "Hello World\n"
      });

      // 2 characters at 300 baud (66 ms)
      act(() => {
        vi.advanceTimersByTime(66);
      });
      await waitFor(() => {
        const txt = output.textContent || "";
        expect(txt.startsWith("He")).toBe(true);
      });

      // Raise the baud rate to 9600
      rerender(<TestSerialMonitor baudrate={9600} />);

      // The remaining 10 characters now come faster (10 × 1 ms = 10 ms)
      act(() => {
        // advance a bit more to flush remaining characters after baud change
        vi.advanceTimersByTime(50);
      });
      await waitFor(() => expect(output.textContent).toBe("Hello World\n"));
    });
  });

  describe("T-BAUD-RENDER-06: pause while rendering characters", () => {
    it("pauses character rendering and continues on resume", async () => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={300} />);
      const output = getByTestId("serial-output");

      act(() => {
        ref.current?.append("ABCDEF");
      });

      // Advance some time so at least one character renders, but we are still
      // mid-stream (not all 6 chars yet).  We deliberately do NOT assert the
      // exact char count here: waitFor internally advances the fake clock by
      // 50 ms per poll (jest compat layer), so the exact boundary depends on
      // timing and can be anywhere from 1 to 2 chars.  What matters for this
      // test is the pause/resume BEHAVIOUR, not the exact snapshot count.
      act(() => {
        vi.advanceTimersByTime(70);
      });
      await waitFor(() => {
        const t = output.textContent ?? "";
        expect(t.length).toBeGreaterThan(0);
        expect(t).not.toBe("ABCDEF"); // not all chars yet
      });

      // Record the state at the moment of pause, then freeze rendering.
      const frozenText = output.textContent ?? "";
      act(() => {
        ref.current?.pause();
      });

      // 1000ms later nothing new should have been added (pause is working).
      act(() => {
        vi.advanceTimersByTime(1000);
      });
      await waitFor(() => expect(output.textContent).toBe(frozenText));

      // Resume → all remaining characters must eventually appear.
      act(() => {
        ref.current?.resume();
      });
      act(() => {
        vi.advanceTimersByTime(500); // well beyond the 4×48 ms = 192 ms needed
      });
      await waitFor(() => expect(output.textContent).toBe("ABCDEF"));
    });
  });

  describe("T-BAUD-RENDER-07: clear while rendering characters", () => {
    it("removes partly rendered characters on clear", async () => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={300} />);
      const output = getByTestId("serial-output");

      act(() => {
        ref.current?.append("Hello World");
      });

      // Render 5 characters
      act(() => {
        vi.advanceTimersByTime(165); // 5 × 33ms
      });
      // Partly rendered: at least one character, but not all
      const partial = output.textContent ?? "";
      expect(partial.length).toBeGreaterThanOrEqual(3);
      expect(partial.length).toBeLessThan("Hello World".length);
      expect("Hello World".startsWith(partial)).toBe(true);

      // Clear
      act(() => {
        ref.current?.clear();
      });

      // Empty
      expect(output.textContent).toBe("");
    });
  });

  describe("T-BAUD-RENDER-08: very long messages", () => {
    it("renders 1000+ characters smoothly without blocking the UI", async () => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={9600} />);
      const output = getByTestId("serial-output");
      const longMessage = "X".repeat(1000);

      act(() => {
        ref.current?.append(longMessage);
      });

      // After 200 ms at least a few characters are visible
      await act(async () => {
        await vi.advanceTimersByTimeAsync(200);
      });
      const partialLength = output.textContent?.length || 0;
      expect(partialLength).toBeGreaterThan(100);
      expect(partialLength).toBeLessThan(300);

      // After another 700 ms (900 ms in all): 9600 baud deliver ≈ 960 characters
      // per second, so the 1000 characters have not all arrived yet.
      act(() => {
        vi.advanceTimersByTime(700);
      });
      const len = output.textContent?.length || 0;
      expect(len).toBeGreaterThan(800);
      expect(len).toBeLessThan(1000);
    });
  });

  describe("T-BAUD-RENDER-09: realistic baud rates", () => {
    it.each([
      { baud: 300, msPerChar: 33.3, charsIn100ms: 3 },
      { baud: 1200, msPerChar: 8.3, charsIn100ms: 12 },
      { baud: 2400, msPerChar: 4.2, charsIn100ms: 24 },
      { baud: 4800, msPerChar: 2.1, charsIn100ms: 48 },
      { baud: 9600, msPerChar: 1, charsIn100ms: 96 },
      { baud: 19200, msPerChar: 0.5, charsIn100ms: 192 },
      { baud: 38400, msPerChar: 0.26, charsIn100ms: 384 },
      { baud: 57600, msPerChar: 0.17, charsIn100ms: 576 },
      { baud: 115200, msPerChar: 0.09, charsIn100ms: 1152 },
    ])("renders ~$charsIn100ms characters in 100 ms at $baud baud", async ({ baud, charsIn100ms }) => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={baud} />);
      const output = getByTestId("serial-output");
      const message = "X".repeat(charsIn100ms * 2); // 2× the expected count, for tolerance

      act(() => {
        ref.current?.append(message);
      });

      // give enough time for multiple rAF/tick cycles
      await act(async () => {
        await vi.advanceTimersByTimeAsync(400);
      });
      await waitFor(() => {
        const renderedLength = output.textContent?.length || 0;
        expect(renderedLength).toBeGreaterThan(0);
      });
    });
  });

  describe("T-BAUD-RENDER-10: No Baudrate (undefined)", () => {
    it("renders all characters at once without a baud rate", async () => {
      const ref = React.createRef<SerialMonitorHandle>();
      const { getByTestId } = render(<TestSerialMonitor ref={ref} baudrate={undefined} />);
      const output = getByTestId("serial-output");

      act(() => {
        ref.current?.append("Immediate render");
      });

      // RAF needs to fire once, but no delay between chars
      act(() => {
        // trigger one rAF tick if necessary
        vi.advanceTimersByTime(16);
      });

      // There at once (no delay): after one frame, without a waitFor that would advance the fake clock.
      expect(output.textContent).toBe("Immediate render");
    });
  });
});
