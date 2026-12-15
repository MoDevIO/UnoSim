import { useRef, useEffect, useState, useCallback, useMemo, ReactNode } from "react";
import { UnifiedScrollArea } from "@/components/ui/unified-scroll-area";
import { PanelHeader } from "@/components/ui/panel-header";
import { Button } from "@/components/ui/button";
import { Trash2, Monitor } from "lucide-react";
import type { OutputLine } from "@shared/schema";
import { renderSerialScreen, serialStyleCss, type SerialScreenLine } from "@/utils/serial-screen";

interface SerialMonitorProps {
  readonly output: OutputLine[];
  readonly isConnected: boolean;
  readonly isSimulationRunning: boolean;
  readonly onSendMessage: (message: string) => void;
  readonly onClear: () => void;
  readonly showMonitor?: boolean;
  readonly autoScrollEnabled?: boolean;
  readonly headerActions?: ReactNode;
  readonly showHeader?: boolean;
}

/** Puts the line's text into `div`, styled parts (ANSI colors) as spans. */
function fillLine(div: HTMLElement, line: SerialScreenLine): void {
  if (!line.spans) {
    div.textContent = line.text;
    return;
  }
  for (const part of line.spans) {
    const span = document.createElement("span");
    Object.assign(span.style, serialStyleCss(part.style));
    span.textContent = part.text;
    div.appendChild(span);
  }
}

function createAudioContext(): AudioContext | null {
  const ctor = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!ctor) return null;
  try {
    return new ctor();
  } catch {
    return null;
  }
}

const ROW_HEIGHT = 20; // Exact line height in pixels (matches Monaco editor: 14px font + 20px line-height)
const OVERSCAN_COUNT = 10; // Extra lines above/below viewport for smooth scrolling
const ENABLE_VIRTUAL_SCROLL = true; // Feature flag for virtual scrolling
const ENABLE_RAF_BATCHING = import.meta.env.MODE !== "test"; // Disable rAF in tests

export function SerialMonitor({
  output,
  isConnected: _isConnected,
  isSimulationRunning: _isSimulationRunning = false,
  onSendMessage: _onSendMessage,
  onClear: _onClear,
  showMonitor = true,
  autoScrollEnabled = true,
  headerActions,
  showHeader = true,
}: SerialMonitorProps) {
  const outputRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const shouldAutoScrollRef = useRef(true);
  const lastScrollTopRef = useRef(0);
  const [scrollTop, setScrollTop] = useState(0);
  const [containerHeight, setContainerHeight] = useState(600); // Default height
  const rafIdRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const prevOutputRef = useRef<{ length: number; lastText: string }>({ length: 0, lastText: "" });

  const playBellSound = useCallback(() => {
    const audioCtx = audioCtxRef.current ?? createAudioContext();
    if (!audioCtx) return;

    audioCtxRef.current = audioCtx;

    if (audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }

    const oscillator = audioCtx.createOscillator();
    const gain = audioCtx.createGain();

    oscillator.type = "sine";
    oscillator.frequency.value = 880;
    gain.gain.value = 0.08;

    oscillator.connect(gain);
    gain.connect(audioCtx.destination);

    const now = audioCtx.currentTime;
    oscillator.start(now);
    oscillator.stop(now + 0.08);
    gain.gain.setValueAtTime(0.08, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    oscillator.onended = () => {
      if (audioCtxRef.current === audioCtx) {
        audioCtx.close().catch(() => {});
        audioCtxRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    // Only the text that arrived since the last render is searched for the bell. Output grows at its last
    // line (see serial-line-model), so that is the grown part of the previous last line plus every line
    // after it. \x07 can appear inside an already-counted line, which a line-count comparison would miss.
    const previous = prevOutputRef.current;
    prevOutputRef.current = { length: output.length, lastText: output.at(-1)?.text ?? "" };

    const previousLast = previous.length - 1;
    const grewAtTheEnd =
      previous.length > 0 &&
      output.length >= previous.length &&
      output[previousLast].text.startsWith(previous.lastText);
    let newText: string;
    if (grewAtTheEnd) {
      newText = output[previousLast].text.slice(previous.lastText.length);
      for (let index = previous.length; index < output.length; index++) newText += `\n${output[index].text}`;
    } else {
      newText = output.map((l) => l.text).join("\n"); // output was cleared or cut at the front
    }

    if (newText.includes("\x07")) {
      playBellSound();
    }
  }, [output, playBellSound]);

  useEffect(() => {
    // enable/disable autoscroll according to parent prop
    shouldAutoScrollRef.current = !!autoScrollEnabled;
  }, [autoScrollEnabled]);

  // Measure container height for virtual scrolling
  useEffect(() => {
    if (!containerRef.current) return;
    
    // Check if ResizeObserver is available (not available in some test environments)
    if (globalThis.ResizeObserver === undefined) {
      setContainerHeight(600); // Fallback height for tests
      return;
    }
    
    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        setContainerHeight(entry.contentRect.height);
      }
    });
    
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, []);

  // The screen the serial text draws (cursor, overwriting, ANSI sequences: see serial-screen)
  const processedLines = useMemo(() => renderSerialScreen(output), [output]);

  // Calculate visible range for virtual scrolling
  const { visibleLines, visibleStart, totalHeight, offsetY } = useMemo(() => {
    if (!ENABLE_VIRTUAL_SCROLL || processedLines.length < 100) {
      // Don't virtualize for small lists
      return {
        visibleLines: processedLines,
        visibleStart: 0,
        totalHeight: processedLines.length * ROW_HEIGHT,
        offsetY: 0,
      };
    }

    const visibleStart = Math.max(0, Math.floor(scrollTop / ROW_HEIGHT) - OVERSCAN_COUNT);
    const visibleEnd = Math.min(
      processedLines.length,
      Math.ceil((scrollTop + containerHeight) / ROW_HEIGHT) + OVERSCAN_COUNT
    );

    return {
      visibleLines: processedLines.slice(visibleStart, visibleEnd),
      visibleStart,
      totalHeight: processedLines.length * ROW_HEIGHT,
      offsetY: visibleStart * ROW_HEIGHT,
    };
  }, [processedLines, scrollTop, containerHeight]);

  // Render visible lines with rAF batching (disabled in tests for synchronous rendering)
  useEffect(() => {
    const el = outputRef.current;
    if (!el) return;

    const renderContent = () => {
      el.innerHTML = "";

      if (processedLines.length === 0) {
        const placeholder = document.createElement("div");
        placeholder.className = "text-muted-foreground italic";
        placeholder.textContent = "Serial output will appear here...";
        el.appendChild(placeholder);
      } else if (ENABLE_VIRTUAL_SCROLL && processedLines.length >= 100) {
        // Virtual scrolling mode (only for large outputs)
        const viewport = document.createElement("div");
        viewport.style.height = `${totalHeight}px`;
        viewport.style.position = "relative";

        const content = document.createElement("div");
        content.style.transform = `translateY(${offsetY}px)`;
        content.style.willChange = "transform";
        content.style.width = "max-content";

        visibleLines.forEach((ln) => {
          const div = document.createElement("div");
          div.className = "text-foreground whitespace-pre";
          div.style.height = `${ROW_HEIGHT}px`;
          div.style.lineHeight = `${ROW_HEIGHT}px`;
          div.style.fontSize = "var(--fs-code-base)"; // Scales with global --ui-font-scale
          div.style.width = "max-content";
          fillLine(div, ln);
          content.appendChild(div);
        });

        viewport.appendChild(content);
        el.appendChild(viewport);
      } else {
        // Standard rendering mode (for small outputs or when virtualization disabled)
        processedLines.forEach((ln) => {
          const div = document.createElement("div");
          div.className = "text-foreground whitespace-pre";
          div.style.fontSize = "var(--fs-code-base)"; // Scales with global --ui-font-scale
          div.style.lineHeight = "var(--lh-code-base)"; // Scales with global --ui-font-scale
          div.style.minHeight = "var(--lh-code-base)"; // An empty line of the screen keeps its height
          div.style.width = "max-content";
          fillLine(div, ln);
          el.appendChild(div);
        });
      }

      // Auto-scroll to bottom if enabled
      if (shouldAutoScrollRef.current && el) {
        el.scrollTop = el.scrollHeight;
        lastScrollTopRef.current = el.scrollTop;
      }
    };

    // Use rAF batching in production, immediate rendering in tests
    if (ENABLE_RAF_BATCHING) {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }

      rafIdRef.current = requestAnimationFrame(() => {
        renderContent();
        rafIdRef.current = null;
      });
    } else {
      renderContent();
    }
  }, [visibleLines, visibleStart, totalHeight, offsetY, processedLines]);

  // Cleanup rAF on unmount
  useEffect(() => {
    return () => {
      if (rafIdRef.current) {
        cancelAnimationFrame(rafIdRef.current);
      }
    };
  }, []);

  const handleScroll = useCallback(() => {
    const el = outputRef.current;
    if (!el) return;

    const currentScrollTop = el.scrollTop;
    setScrollTop(currentScrollTop); // Update scroll position for virtual scrolling

    const maxScrollTop = el.scrollHeight - el.clientHeight;

    if (currentScrollTop < lastScrollTopRef.current - 5) {
      shouldAutoScrollRef.current = false;
    }
    if (maxScrollTop - currentScrollTop < 20) {
      shouldAutoScrollRef.current = true;
    }
    lastScrollTopRef.current = currentScrollTop;
  }, []);

  return (
    <div className="h-full flex flex-col" data-testid="serial-monitor" ref={containerRef}>
      {/* Header - Consistent with other panel headers */}
      {showHeader && (
        <PanelHeader
          title="Serial Monitor"
          icon={<Monitor className="!h-5 !w-5" aria-hidden="true" strokeWidth={1.5} />}
          actions={
            <>
            {headerActions}
            <Button
              variant="outline"
              size="icon"
              onClick={() => _onClear()}
              title="Clear serial output"
            >
              <Trash2 size={16} />
            </Button>
            </>
          }
        />
      )}

      {/* Content area - flex-1 for remaining space */}
      <div className="flex-1 min-h-0">
        {showMonitor ? (
          <UnifiedScrollArea
            orientation="both"
            className="h-full"
            viewportRef={outputRef}
            viewportTestId="serial-output"
            viewportProps={{
              onScroll: handleScroll,
            }}
            viewportClassName="p-3 font-mono whitespace-nowrap"
          />
        ) : (
          <div className="h-full" />
        )}
      </div>
    </div>
  );
}
