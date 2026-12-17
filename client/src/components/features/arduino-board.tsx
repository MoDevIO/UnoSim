import { useEffect, useLayoutEffect, useState, useRef, useCallback, useMemo, memo } from "react";
import { createPortal } from "react-dom";
import { Cpu, Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useTelemetryStore } from "@/hooks/use-telemetry-store";
import { usePinPollingEngine } from "@/hooks/use-pin-polling-engine";
import { sanitizeBoardColor } from "@/lib/board-color";
import {
  ANALOG_AUTO_APPLY_SETTING,
  BOARD_COLOR_SETTING,
  DEBUG_MODE_SETTING,
  useSetting,
  writeSetting,
} from "@/lib/settings-store";
import { fetchBoardSvg } from "@/lib/board-svg";
import { decorateBoardOverlay, interactiveTarget, isActivationKey, pinOfClickArea } from "@/lib/board-accessibility";
import { BoardLoadState } from "@/components/features/board-load-state";
import { Logger } from "@shared/logger";
import { BOARD_ARTWORK_PCB_FILL, DEFAULT_BOARD_ID, getBoard, type BoardId } from "@shared/boards";
import { activeAnalogPinTitle, activePinLabel, isAnalogPin } from "@/lib/active-board";
import { type BoardView, DEFAULT_LOGO_PLACEMENT, boardView, boardDisplayScale } from "@/lib/board-view";
import type { RuntimeSimulationStatus } from "@shared/types/arduino.types";
import type { PinState } from "@/hooks/use-simulation-store";

const logger = new Logger("ArduinoBoard");

type TelemetryData = {
  intendedPinChangesPerSecond: number;
  droppedPinChangesPerSecond: number;
  batchesPerSecond: number;
  avgStatesPerBatch: number;
};

/** Displays live telemetry metrics in the board header (debug mode). */
const TelemetryMetrics = memo(function TelemetryMetrics({
  telemetry,
}: {
  telemetry: TelemetryData | null;
}) {
  return (
    <div
      className="ml-4 flex items-center gap-4 text-muted-foreground border-l pl-4"
      style={{ fontSize: "var(--fs-body-xs)" }}
      data-testid="telemetry-metrics"
    >
      {telemetry ? (
        <>
          <div className="flex flex-col leading-tight" data-testid="telemetry-pin-changes">
            <span className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "calc(9px * var(--ui-font-scale))" }}>Pin Changes</span>
            <span className="font-mono text-accent-cyan" style={{ fontSize: "calc(11px * var(--ui-font-scale))" }} data-testid="telemetry-pin-changes-value">
              {telemetry.intendedPinChangesPerSecond.toFixed(0)} /s
              {telemetry.droppedPinChangesPerSecond > 0 && (
                <span className="ml-1 text-status-warning" data-testid="telemetry-dropped">
                  ({telemetry.droppedPinChangesPerSecond.toFixed(0)} dropped)
                </span>
              )}
            </span>
          </div>
          <div className="flex flex-col leading-tight" data-testid="telemetry-batching">
            <span className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "calc(9px * var(--ui-font-scale))" }}>Batching</span>
            <span className="font-mono text-accent-cyan" style={{ fontSize: "calc(11px * var(--ui-font-scale))" }} data-testid="telemetry-batching-value">
              {telemetry.batchesPerSecond.toFixed(0)} bat/s ·{" "}
              {telemetry.avgStatesPerBatch.toFixed(0)} st/bat
            </span>
          </div>
        </>
      ) : (
        <div className="flex flex-col leading-tight" data-testid="telemetry-loading">
          <span className="uppercase tracking-wider text-muted-foreground" style={{ fontSize: "calc(9px * var(--ui-font-scale))" }}>Metrics</span>
          <span className="font-mono text-muted-foreground" style={{ fontSize: "calc(11px * var(--ui-font-scale))" }}>…</span>
        </div>
      )}
    </div>
  );
});

/** Eye/EyeOff toggle button for I/O value visibility. */
const VisibilityToggle = memo(function VisibilityToggle({
  showPWMValues,
  onToggle,
}: {
  showPWMValues: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="flex items-center ml-3">
      <Button
        variant="outline"
        size="icon"
        onClick={onToggle}
        title={showPWMValues ? "Hide I/O values" : "Show I/O values"}
        aria-label={showPWMValues ? "Hide I/O values" : "Show I/O values"}
      >
        {showPWMValues ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </Button>
    </div>
  );
});


interface ArduinoBoardProps {
  readonly pinStates?: PinState[];
  readonly isSimulationRunning?: boolean;
  readonly simulationStatus?: RuntimeSimulationStatus;
  readonly txActive?: number; // TX activity counter (changes trigger blink)
  readonly rxActive?: number; // RX activity counter (changes trigger blink)
  readonly onReset?: () => void; // Callback when reset button is clicked
  readonly onPinToggle?: (pin: number, newValue: number) => void; // Callback when an INPUT pin is clicked
  readonly analogPins?: number[]; // array of internal pin numbers for analog pins (14..19 on the Uno, up to 21 on the Nano)
  /** The board to draw (plan P4.4); the Uno when absent. */
  readonly boardId?: BoardId;
  readonly onAnalogChange?: (pin: number, value: number) => void;
  readonly controlsDisabled?: boolean;
}

/**
 * Helper to clean up XML declarations and apply consistent SVG styles
 */
function preprocessSvg(content: string): string {
  return content.replaceAll(/<\?xml[^?]*\?>/g, "");
}

type SliderPosition = {
  pin: number;
  leftPct: number;
  topPct: number;
  value: number;
  sliderLen: number;
  placement: "above" | "below";
};

/**
 * Derive dialog placement from slider info and y-position.
 * Extracted to fix S3358 (nested ternary).
 */
function getAnalogDialogPlacement(
  info: SliderPosition | undefined,
  topPct: number,
): "above" | "below" {
  if (info) return info.placement;
  return topPct < 50 ? "below" : "above";
}

/**
 * Read a CSS custom property from :root and parse it as a number (px or raw).
 */
function getCssNumber(prop: string, fallback: number): number {
  try {
    const raw = getComputedStyle(document.documentElement).getPropertyValue(prop).trim();
    const n = Number.parseFloat(raw);
    return Number.isNaN(n) ? fallback : n;
  } catch {
    return fallback;
  }
}


/**
 * Gets computed spacing token values at runtime
 * Allows us to keep SVG scaling calculations using semantic variables
 */
function getComputedSpacingToken(tokenName: string): number {
  const FALLBACKS: Record<string, number> = {
    '--svg-safe-margin': 4,
    '--svg-label-padding': 2,
  };
  return getCssNumber(tokenName, FALLBACKS[tokenName] ?? 4);
}
/**
 * Compute slider positions for all analog pins from the overlay SVG element.
 * Extracted to reduce Cognitive Complexity of the slider-positions useEffect (S3776).
 */
function computeSliderPositionsFromSvg(
  svgEl: SVGSVGElement,
  analogPins: number[],
  view: Pick<BoardView, "width" | "height">,
): SliderPosition[] {
  const positions: SliderPosition[] = [];
  const { width: VIEWBOX_WIDTH, height: VIEWBOX_HEIGHT } = view;
  for (const pin of analogPins) {
    if (!isAnalogPin(pin)) continue;
    const label = activePinLabel(pin);
    const candidates = [
      `pin-${label}-state`,
      `pin-${label}-frame`,
      `pin-${label}-click`,
      `pin-${pin}-state`,
      `pin-${pin}-frame`,
      `pin-${pin}-click`,
    ];
    let found: SVGGraphicsElement | null = null;
    for (const id of candidates) {
      const el = svgEl.querySelector<SVGGraphicsElement>(`#${id}`);
      if (el) { found = el; break; }
    }
    if (!found) continue;
    try {
      const bbox = found.getBBox();
      const cx = bbox.x + bbox.width / 2;
      const cy = bbox.y + bbox.height / 2;
      const leftPct = (cx / VIEWBOX_WIDTH) * 100;
      const topPct = (cy / VIEWBOX_HEIGHT) * 100;
      const rawLen = Math.max(16, Math.min(80, bbox.width * 3));
      const placement: "above" | "below" = cy < VIEWBOX_HEIGHT / 2 ? "below" : "above";
      positions.push({ pin, leftPct, topPct, value: 0, sliderLen: rawLen, placement });
    } catch {
      // ignore
    }
  }
  return positions;
}

/**
 * Dispatch a click on a pin element: opens analog dialog for analog pins,
 * or toggles value for digital INPUT pins.
 * Extracted to reduce Cognitive Complexity of handleOverlayClick (S3776).
 */
function dispatchPinClick(
  pin: number,
  pinStates: PinState[],
  analogPins: number[],
  sliderPositions: SliderPosition[],
  onPinToggle: (pin: number, newValue: number) => void,
  onAnalogChange: ((pin: number, value: number) => void) | undefined,
  onOpenAnalogDialog: (
    pin: number,
    value: number,
    leftPct: number,
    topPct: number,
    placement: "above" | "below",
  ) => void,
): void {
  const state = pinStates.find((p) => p.pin === pin);
  const usedAsAnalog = analogPins.includes(pin);
  if (isAnalogPin(pin) && onAnalogChange != null && usedAsAnalog) {
    const info = sliderPositions.find((s) => s.pin === pin);
    const val = state?.value ?? 0;
    const leftPct = info?.leftPct ?? 50;
    const topPct = info?.topPct ?? 50;
    const placement = getAnalogDialogPlacement(info, topPct);
    onOpenAnalogDialog(pin, val, leftPct, topPct, placement);
  } else if (state && (state.mode === "INPUT" || state.mode === "INPUT_PULLUP")) {
    const newValue = state.value > 0 ? 0 : 1;
    logger.debug(`[ArduinoBoard] Pin ${pin} clicked, toggling to ${newValue}`);
    onPinToggle(pin, newValue);
  }
}

export function ArduinoBoard({
  pinStates = [],
  isSimulationRunning = false,
  simulationStatus = "idle",
  txActive = 0,
  rxActive = 0,
  onReset,
  onPinToggle,
  analogPins = [],
  boardId = DEFAULT_BOARD_ID,
  onAnalogChange,
  controlsDisabled = false,
}: ArduinoBoardProps) {
  const view = boardView(boardId);
  const logo = view.logo === false ? undefined : (view.logo ?? DEFAULT_LOGO_PLACEMENT);
  const { width: VIEWBOX_WIDTH, height: VIEWBOX_HEIGHT } = view;
  const boardName = getBoard(boardId).displayName;
  const [svgContent, setSvgContent] = useState<string>("");
  const boardColor = sanitizeBoardColor(useSetting(BOARD_COLOR_SETTING));
  const [overlaySvgContent, setOverlaySvgContent] = useState<string>("");
  const [svgLoadFailed, setSvgLoadFailed] = useState(false);
  const [svgLoadAttempt, setSvgLoadAttempt] = useState(0);
  const [txBlink, setTxBlink] = useState(false);
  const [rxBlink, setRxBlink] = useState(false);
  const [showPWMValues, setShowPWMValues] = useState(false);
  const debugMode = useSetting(DEBUG_MODE_SETTING);
  const { last: telemetry } = useTelemetryStore();
  const txTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const rxTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const [scale, setScale] = useState<number>(1);
  const containerRef = useRef<HTMLDivElement>(null);
  const overlayRef = useRef<HTMLElement>(null);
  const innerWrapperRef = useRef<HTMLDivElement>(null);

  // Slider positions in percent of viewBox (left%, top%)
  const [sliderPositions, setSliderPositions] = useState<
    Array<{
      pin: number;
      leftPct: number;
      topPct: number;
      value: number;
      sliderLen: number;
      placement: "above" | "below";
    }>
  >([]);
  const [analogDialog, setAnalogDialog] = useState<null | {
    open: true;
    pin: number;
    value: number;
    leftPct: number;
    topPct: number;
    placement: "above" | "below";
  }>(null);

  // Handle TX blink (stays on for 100ms after activity)
  useEffect(() => {
    if (txActive > 0) {
      setTxBlink(true);
      if (txTimeoutRef.current) clearTimeout(txTimeoutRef.current);
      txTimeoutRef.current = setTimeout(() => setTxBlink(false), 100);
    }
  }, [txActive]);

  // Handle RX blink (stays on for 100ms after activity)
  useEffect(() => {
    if (rxActive > 0) {
      setRxBlink(true);
      if (rxTimeoutRef.current) clearTimeout(rxTimeoutRef.current);
      rxTimeoutRef.current = setTimeout(() => setRxBlink(false), 100);
    }
  }, [rxActive]);

  // Load both SVGs of the board; a board change (or a retry) loads them again
  useEffect(() => {
    setSvgContent("");
    setOverlaySvgContent("");
    setSvgLoadFailed(false);
    let current = true;
    Promise.all([fetchBoardSvg(view.boardSvg), fetchBoardSvg(view.overlaySvg)])
      .then(([main, overlay]) => {
        if (!current) return;
        setSvgContent(main);
        setOverlaySvgContent(overlay);
      })
      .catch((error: unknown) => {
        if (!current) return;
        logger.warn(`[ArduinoBoard] ${error instanceof Error ? error.message : String(error)}`);
        setSvgLoadFailed(true);
      });
    return () => {
      current = false;
    };
  }, [view, svgLoadAttempt]);

  // Stable reference to ALL current state for polling - updated on every render
  const stateRef = useRef({
    pinStates,
    isSimulationRunning,
    simulationStatus,
    txBlink,
    rxBlink,
    analogPins,
    showPWMValues,
  });
  stateRef.current = {
    pinStates,
    isSimulationRunning,
    simulationStatus,
    txBlink,
    rxBlink,
    analogPins,
    showPWMValues,
  };

  // Fade-Out tracking for LEDs
  const pinIsOnRef = useRef<Map<number, boolean>>(new Map());
  const pinTurnedOffAtRef = useRef<Map<number, number>>(new Map());

  // Use the polling engine hook for all SVG updates
  usePinPollingEngine({
    overlayRef,
    stateRef,
    pinIsOnRef,
    pinTurnedOffAtRef,
  });

  // Compute slider positions for analog pins using SVG bbox (percent of viewBox)
  useEffect(() => {
    const overlay = overlayRef.current;
    const inner = innerWrapperRef.current;
    if (!overlay || !overlaySvgContent || !inner) {
      setSliderPositions([]);
      return;
    }
    const svgEl = overlay.querySelector<SVGSVGElement>("svg");
    if (!svgEl) {
      setSliderPositions([]);
      return;
    }
    setSliderPositions(computeSliderPositionsFromSvg(svgEl, analogPins, view));
  }, [overlaySvgContent, analogPins, view]);

  // Update slider values when pinStates changes (without triggering re-calculation of positions)
  useEffect(() => {
    setSliderPositions((prev) => {
      if (prev.length === 0) return prev;

      const pinMap = new Map(pinStates.map((p) => [p.pin, p]));
      let changed = false;
      const updated = prev.map((slider) => {
        const pinState = pinMap.get(slider.pin);
        const newValue = pinState?.value ?? 0;
        if (newValue !== slider.value) {
          changed = true;
          return { ...slider, value: newValue };
        }
        return slider;
      });

      return changed ? updated : prev;
    });
  }, [pinStates]);

  // The pin that opened the analog dialog gets the focus back when the dialog closes.
  const dialogOpenerRef = useRef<Element | null>(null);
  // Auto-apply sends each change at once while the sketch runs; Cancel and Escape then restore the value
  // the pin had when the dialog opened. The ref says whether this dialog has sent a value yet.
  const analogAutoApply = useSetting(ANALOG_AUTO_APPLY_SETTING);
  const analogAppliedRef = useRef(false);

  // Click and keyboard take the same path: the pin or the reset button the event came from.
  const activate = useCallback(
    (target: EventTarget | null) => {
      const element = interactiveTarget(target);
      if (!element || controlsDisabled) return;

      if (element.id === "reset-click") {
        if (!onReset) return;
        logger.debug("[ArduinoBoard] Reset button clicked");
        onReset();
        return;
      }

      const pin = pinOfClickArea(element);
      if (pin !== undefined && onPinToggle) {
        dialogOpenerRef.current = element;
        dispatchPinClick(
          pin, pinStates, analogPins, sliderPositions, onPinToggle, onAnalogChange,
          (p, v, l, t, pl) => {
            analogAppliedRef.current = false;
            setAnalogDialog({ open: true, pin: p, value: v, leftPct: l, topPct: t, placement: pl });
          },
        );
      }
    },
    [onPinToggle, onReset, pinStates, sliderPositions, onAnalogChange, analogPins, controlsDisabled],
  );

  const closeAnalogDialog = useCallback(() => {
    setAnalogDialog(null);
    const opener = dialogOpenerRef.current;
    dialogOpenerRef.current = null;
    if (opener instanceof SVGElement || opener instanceof HTMLElement) opener.focus();
  }, []);

  const canApplyLive = isSimulationRunning && !controlsDisabled && Boolean(onAnalogChange);
  const sendAnalogLive = useCallback(
    (pin: number, value: number) => {
      analogAppliedRef.current = true;
      onAnalogChange?.(pin, value);
    },
    [onAnalogChange],
  );
  const applyAnalogLive = useCallback(
    (pin: number, value: number) => {
      if (analogAutoApply && canApplyLive) sendAnalogLive(pin, value);
    },
    [analogAutoApply, canApplyLive, sendAnalogLive],
  );
  // Turning auto-apply on sends the value set so far, so the pin matches the dialog at once.
  const changeAnalogAutoApply = useCallback(
    (enabled: boolean, pin: number, value: number) => {
      writeSetting(ANALOG_AUTO_APPLY_SETTING, enabled);
      if (enabled && canApplyLive && value !== analogDialog?.value) sendAnalogLive(pin, value);
    },
    [canApplyLive, analogDialog, sendAnalogLive],
  );
  const cancelAnalogDialog = useCallback(() => {
    if (analogAppliedRef.current && analogDialog && !controlsDisabled) {
      onAnalogChange?.(analogDialog.pin, analogDialog.value);
    }
    analogAppliedRef.current = false;
    closeAnalogDialog();
  }, [analogDialog, controlsDisabled, onAnalogChange, closeAnalogDialog]);

  // One listener each for click and keyboard on the overlay (event delegation to the pins and reset).
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay) return;
    const onClick = (e: Event) => activate(e.target);
    const onKeyDown = (e: KeyboardEvent) => {
      if (!isActivationKey(e.key) || !interactiveTarget(e.target)) return;
      e.preventDefault();
      activate(e.target);
    };
    overlay.addEventListener("click", onClick);
    overlay.addEventListener("keydown", onKeyDown);
    return () => {
      overlay.removeEventListener("click", onClick);
      overlay.removeEventListener("keydown", onKeyDown);
    };
  }, [activate, svgContent]);

  // Use a common reference for all boards; background, overlay and logo share this scale.
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el || !svgContent) return;

    const updateScale = () => {
      const cw = el.clientWidth;
      const ch = el.clientHeight;
      const SAFE_MARGIN = getComputedSpacingToken('--svg-safe-margin');
      setScale(boardDisplayScale(boardId, cw, ch, SAFE_MARGIN));
    };

    updateScale();
    const ro = new ResizeObserver(updateScale);
    ro.observe(el);

    return () => {
      ro.disconnect();
    };
  }, [svgContent, boardId]);

  // Derived SVG strings (memoized to avoid recomputation on every render)
  const modifiedSvg = useMemo(() => {
    if (!svgContent) return "";
    let modified = preprocessSvg(svgContent);
    try {
      modified = modified.replaceAll(new RegExp(BOARD_ARTWORK_PCB_FILL, 'gi'), boardColor);
    } catch { /* ignore regex errors */ }
    const opacity = 1;  // Always show board at full opacity (user requirement: board must be visible before-start and after-stop)
    return modified.replace(
      /<svg([^>]*)>/,
      `<svg$1 style="width: 100%; height: 100%; display: block; opacity: ${opacity};" preserveAspectRatio="xMidYMid meet">`,
    );
  }, [svgContent, boardColor]);

  const overlaySvg = useMemo(() => {
    if (!overlaySvgContent) return "";
    const modified = preprocessSvg(overlaySvgContent)
      .replaceAll('class="click-area"', 'class="click-area cursor-pointer"')
      .replace(
        /<svg([^>]*)>/,
        `<svg$1 style="width: 100%; height: 100%; display: block; position: absolute; top: 0; left: 0;" preserveAspectRatio="xMidYMid meet">`,
      );
    return modified;
  }, [overlaySvgContent]);

  // Pins and reset become focusable buttons with a name that tells the pin and its state.
  useEffect(() => {
    if (overlayRef.current) decorateBoardOverlay(overlayRef.current, boardId, pinStates, controlsDisabled);
  }, [overlaySvg, boardId, pinStates, controlsDisabled]);

  return (
    <div className="h-full flex flex-col bg-card border-t border-border">
      {/* Header */}
      <div className="bg-muted px-[var(--header-padding-x)] border-b border-border flex items-center justify-between h-[var(--ui-header-height)] overflow-hidden">
        <div className="flex items-center space-x-2 min-w-0 whitespace-nowrap">
          <Cpu className="text-white opacity-95 h-5 w-5" strokeWidth={1.67} />
          <span className="sr-only">{boardName} Board</span>
          {debugMode && isSimulationRunning && (
            <TelemetryMetrics telemetry={telemetry} />
          )}
        </div>
        <VisibilityToggle
          showPWMValues={showPWMValues}
          onToggle={() => setShowPWMValues(!showPWMValues)}
        />
      </div>

      {/* Board Visualization */}
      <div className="flex-1 overflow-auto p-0 flex items-center justify-center bg-background min-h-0">
        {svgContent && overlaySvgContent ? (
          <div
            ref={containerRef}
            className="relative flex items-center justify-center"
            style={{
              filter: "drop-shadow(0 4px 6px rgba(0, 0, 0, 0.4))",
              width: "100%",
              height: "100%",
            }}
          >
            {/* Darken overlay covering entire board area (not scaled) */}
            <div
              className="absolute inset-0 transition-opacity duration-300 ease-in-out pointer-events-none"
              style={{
                background: "rgba(0,0,0,0.45)",
                opacity: 0,  // Overlay always hidden to keep board fully visible (user requirement: no black screen)
                zIndex: 20,
              }}
            />
            {/* Scaled inner wrapper to fit both width and height */}
            <div
              ref={innerWrapperRef}
              style={{
                position: "relative",
                width: `${VIEWBOX_WIDTH}px`,
                height: `${VIEWBOX_HEIGHT}px`,
                flexShrink: 0,
                transform: `scale(${scale})`,
                transformOrigin: "center",
              }}
            >
              {/* Main SVG - static background */}
              <div
                style={{ position: "relative", width: "100%", height: "100%" }}
                dangerouslySetInnerHTML={{ __html: modifiedSvg }}
              />
              {/* Board branding is omitted for the bare ATtiny package. */}
              {logo && <div className="pointer-events-none absolute inset-0">
                <img
                  src="/TH_Koeln_Logo.svg"
                  alt=""
                  aria-hidden="true"
                  className="absolute"
                  style={{
                    left: `${logo.left}%`,
                    top: `${logo.top}%`,
                    width: `${logo.width}%`,
                    height: `${logo.height}%`,
                    objectFit: "contain",
                    transform: "translate(-50%, -50%)",
                  }}
                />
              </div>}
              {/* Overlay SVG - dynamic visualization and click handling */}
              <fieldset
                ref={overlayRef as React.RefObject<HTMLFieldSetElement>}
                aria-label="Arduino board"
                className="arduino-overlay absolute inset-0 m-0 min-w-0 border-0 p-0"
                title={controlsDisabled ? "Server connection required" : undefined}
                style={{ cursor: controlsDisabled ? "default" : "pointer", display: "block", width: "100%", height: "100%" }}
              >
                <div dangerouslySetInnerHTML={{ __html: overlaySvg }} />
              </fieldset>
              {/* analog dialog is rendered as a portal to avoid affecting layout */}
              <AnalogDialogPortal
                dialog={analogDialog}
                overlayRef={overlayRef}
                onClose={cancelAnalogDialog}
                onConfirm={(pin: number, value: number) => {
                  if (controlsDisabled) return;
                  analogAppliedRef.current = false;
                  try {
                    if (onAnalogChange) onAnalogChange(pin, value);
                  } finally {
                    closeAnalogDialog();
                  }
                }}
                onApply={applyAnalogLive}
                autoApply={analogAutoApply}
                onAutoApplyChange={changeAnalogAutoApply}
                controlsDisabled={controlsDisabled}
              />
            </div>
          </div>
        ) : (
          <BoardLoadState failed={svgLoadFailed} onRetry={() => setSvgLoadAttempt((attempt) => attempt + 1)} />
        )}
      </div>
    </div>
  );
}

interface AnalogDialogPortalProps {
  readonly dialog:
    | {
        open: true;
        pin: number;
        value: number;
        leftPct: number;
        topPct: number;
        placement: "above" | "below";
      }
    | null;
  readonly overlayRef: React.RefObject<HTMLElement | null> | null;
  readonly onClose: () => void;
  readonly onConfirm: (pin: number, value: number) => void;
  readonly onApply: (pin: number, value: number) => void;
  readonly autoApply: boolean;
  readonly onAutoApplyChange: (enabled: boolean, pin: number, value: number) => void;
  readonly controlsDisabled: boolean;
}

function getAnalogDialogCoordinates(
  overlayRef: React.RefObject<HTMLElement | null> | null,
  dialog: {
    open: true;
    pin: number;
    placement: "above" | "below";
  },
) {
  if (!overlayRef?.current) return null;

  const svgEl = overlayRef.current.querySelector("svg");
  if (!svgEl) return null;

  // The state dot of the pin: `pin-A15-state` for an analog input of the board (its label), else `pin-<n>-state`.
  const el =
    svgEl.querySelector<SVGGraphicsElement>(`#pin-${activePinLabel(dialog.pin)}-state`) ||
    svgEl.querySelector<SVGGraphicsElement>(`#pin-${dialog.pin}-state`);
  if (!el) return null;

  const rect = el.getBoundingClientRect();
  const dialogWidth = getCssNumber("--dialog-width-small", 220);
  const dialogHeight = getCssNumber("--dialog-height-small", 136);
  const pointerOffset = getCssNumber("--dialog-offset-pointer", 6);
  const viewportMargin = 8;

  let left = rect.left + rect.width / 2 - dialogWidth / 2;
  let top =
    dialog.placement === "below"
      ? rect.bottom + pointerOffset
      : rect.top - dialogHeight - pointerOffset;

  left = Math.max(viewportMargin, Math.min(globalThis.innerWidth - dialogWidth - viewportMargin, left));
  top = Math.max(viewportMargin, Math.min(globalThis.innerHeight - dialogHeight - viewportMargin, top));

  const pinLabel = activeAnalogPinTitle(dialog.pin);

  return { left, top, dialogWidth, dialogHeight, pinLabel };
}

/** Escape closes the dialog. Re-attached on every render so it always calls the current handler. */
const escapeHandlers = new WeakMap<HTMLDialogElement, (e: KeyboardEvent) => void>();
function attachEscape(node: HTMLDialogElement | null, onClose: () => void): void {
  if (!node) return;
  const previous = escapeHandlers.get(node);
  if (previous) node.removeEventListener("keydown", previous);
  const handler = (e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    e.stopPropagation();
    onClose();
  };
  escapeHandlers.set(node, handler);
  node.addEventListener("keydown", handler);
}

function AnalogDialogPortal(props: AnalogDialogPortalProps) {
  const { dialog, overlayRef, onClose, onConfirm, onApply, autoApply, onAutoApplyChange, controlsDisabled } = props;
  if (!dialog) return null;

  const coords = getAnalogDialogCoordinates(overlayRef, dialog);
  if (!coords) return null;

  return createPortal(
    <dialog
      open
      aria-modal="true"
      aria-labelledby="analog-dialog-title"
      ref={(node) => attachEscape(node, onClose)}
      style={{
        margin: 0,
        border: "none",
        position: "fixed",
        left: coords.left,
        top: coords.top,
        width: coords.dialogWidth,
        background: "rgba(20,20,20,0.95)",
        color: "var(--color-surface-muted)",
        padding: "var(--dialog-padding-inline)",
        borderRadius: 6,
        boxShadow: "0 8px 24px rgba(0,0,0,0.6)",
        zIndex: 10000,
      }}
    >
      <div id="analog-dialog-title" style={{ fontSize: "var(--fs-label-lg)", marginBottom: "var(--dialog-offset-pointer)" }}>
        {coords.pinLabel}
      </div>
      {controlsDisabled && (
        <output className="mb-2 text-ui-xs text-muted-foreground" aria-live="polite">
          Server connection required
        </output>
      )}
      <DialogInner
        dialog={dialog}
        onClose={onClose}
        onConfirm={onConfirm}
        onApply={onApply}
        autoApply={autoApply}
        onAutoApplyChange={onAutoApplyChange}
        controlsDisabled={controlsDisabled}
      />
    </dialog>,
    document.body,
  );
}


function DialogInner(props: {
  readonly dialog: { open: true; pin: number; value: number };
  readonly onClose: () => void;
  readonly onConfirm: (pin: number, value: number) => void;
  readonly onApply: (pin: number, value: number) => void;
  readonly autoApply: boolean;
  readonly onAutoApplyChange: (enabled: boolean, pin: number, value: number) => void;
  readonly controlsDisabled: boolean;
}) {
  const { dialog, onClose, onConfirm, onApply, autoApply, onAutoApplyChange, controlsDisabled } = props;
  const [val, setVal] = useState<number>(dialog.value);
  const change = (next: number) => {
    setVal(next);
    onApply(dialog.pin, next);
  };
  useEffect(() => setVal(dialog.value), [dialog.value]);
  const valueInput = useRef<HTMLInputElement>(null);
  useEffect(() => valueInput.current?.focus(), []);
  return (
    <div>
      <div style={{ display: "flex", gap: "var(--space-sm)", alignItems: "center" }}>
        <label htmlFor="analog-dialog-slider" className="sr-only">Analog value, slider</label>
        <input
          id="analog-dialog-slider"
          type="range"
          min={0}
          max={1023}
          step={1}
          value={val}
          onChange={(e) => change(Number((e.target as HTMLInputElement).value))}
          style={{ flex: 1 }}
        />
        <label htmlFor="analog-dialog-value" className="sr-only">Analog value (0 to 1023)</label>
        <input
          id="analog-dialog-value"
          ref={valueInput}
          type="number"
          min={0}
          max={1023}
          value={val}
          onChange={(e) =>
            change(Math.max(0, Math.min(1023, Number(e.target.value || 0))))
          }
          style={{
            width: 64,
            background: "transparent",
            color: "var(--color-surface-muted)",
            border: "1px solid rgba(255,255,255,0.08)",
            padding: "var(--space-xs)",
            borderRadius: 4,
          }}
        />
      </div>
      <label className="mt-2 flex items-center gap-1 text-ui-xs" title="Apply each change at once">
        <input
          type="checkbox"
          checked={autoApply}
          onChange={(e) => onAutoApplyChange(e.target.checked, dialog.pin, val)}
        />
        <span>Auto-apply</span>
      </label>
      <div
        style={{
          display: "flex",
          justifyContent: "flex-end",
          gap: "var(--space-sm)",
          marginTop: "var(--space-sm)",
        }}
      >
        <Button
          onClick={onClose}
          variant="outline"
        >
          Cancel
        </Button>
        <Button
          onClick={() => onConfirm(dialog.pin, val)}
          variant="default"
          disabled={controlsDisabled}
          title={controlsDisabled ? "Server connection required" : undefined}
        >
          Confirm
        </Button>
      </div>
    </div>
  );
}
