import { useEffect, useRef } from "react";
import type { PinState } from "@/hooks/use-simulation-store";
import type { BoardPin } from "@shared/board-pins";
import { activeAnalogPins, activeLedBuiltin, activePins, activePwmPins, isActivePwmPin } from "@/lib/active-board";
import { useEventCallback } from "@/hooks/use-event-callback";
import { subscribeSetting } from "@/lib/settings-store";
import { UI_FONT_SCALE_SETTING } from "@/lib/font-scale-utils";

// Constants
/** Height of the Uno drawing; the fallback where the SVG names no view box. */
const VIEWBOX_HEIGHT = 209;
const FADE_OUT_MS = 200;

/**
 * Design tokens are read once and again after the UI font scale changed: `getComputedStyle` forces a style
 * recalculation, and the label code asked for the same values on every update of every pin.
 */
const tokenCache = new Map<string, string>();
const spacingTokenCache = new Map<string, number>();

function invalidateTokenCaches(): void {
  tokenCache.clear();
  spacingTokenCache.clear();
}

/**
 * Helper function to get computed typography token values
 * Reads CSS variables and returns the actual pixel value considering font scaling.
 * Handles calc() expressions by reading --ui-font-scale directly and multiplying.
 */
function getComputedTokenValue(tokenName: string): string {
  const cached = tokenCache.get(tokenName);
  if (cached !== undefined) return cached;
  const value = readTokenValue(tokenName);
  tokenCache.set(tokenName, value);
  return value;
}

function readTokenValue(tokenName: string): string {
  const BASE_SIZES: Record<string, number> = {
    '--fs-label-sm': 8,
    '--fs-label-lg': 12,
  };
  try {
    const computedStyle = getComputedStyle(document.documentElement);
    // Read --ui-font-scale (stored as plain number e.g. "1" or "1.25")
    const scaleStr = computedStyle.getPropertyValue('--ui-font-scale').trim();
    const scale = Number.parseFloat(scaleStr) || 1;
    const base = BASE_SIZES[tokenName];
    if (base !== undefined) return String(base * scale);
    // Fallback: try to parse the raw value (works for plain px values)
    const value = computedStyle.getPropertyValue(tokenName).trim();
    const n = Number.parseFloat(value.replace(/px$/, ''));
    return Number.isNaN(n) ? '8' : String(n);
  } catch {
    return String(BASE_SIZES[tokenName] ?? 8);
  }
}

/**
 * Gets computed spacing token values at runtime
 */
function getComputedSpacingToken(tokenName: string): number {
  const cached = spacingTokenCache.get(tokenName);
  if (cached !== undefined) return cached;
  const value = readSpacingToken(tokenName);
  spacingTokenCache.set(tokenName, value);
  return value;
}

function readSpacingToken(tokenName: string): number {
  try {
    const root = document.documentElement;
    const computedStyle = getComputedStyle(root);
    const value = computedStyle.getPropertyValue(tokenName).trim();
    if (value.includes('rem')) {
      return Number.parseFloat(value) * 16;
    }
    if (value.includes('px')) {
      return Number.parseFloat(value);
    }
    return Number.parseFloat(value);
  } catch {
    if (tokenName === '--svg-safe-margin') return 4;
    if (tokenName === '--svg-label-padding') return 2;
    return 4;
  }
}

// ─── Pure module-level helpers (no hook state needed) ───────────────────────

/**
 * An element of the board overlay by id. The overlay SVG does not change while it is shown, and the polling
 * loop looks up three elements per pin every 10 ms (the Mega has 70 pins), so the lookups are remembered per SVG.
 */
const overlayElements = new WeakMap<SVGSVGElement, Map<string, Element | null>>();

function pinElement<T extends Element>(svgEl: SVGSVGElement, id: string): T | null {
  let known = overlayElements.get(svgEl);
  if (!known) {
    known = new Map();
    overlayElements.set(svgEl, known);
  }
  if (!known.has(id)) known.set(id, svgEl.querySelector(`#${id}`));
  return known.get(id) as T | null;
}

function rememberElement(svgEl: SVGSVGElement, id: string, element: Element): void {
  let known = overlayElements.get(svgEl);
  if (!known) {
    known = new Map();
    overlayElements.set(svgEl, known);
  }
  known.set(id, element);
}

type LabelRotateOpts = { translateY: number; localX: number; anchor: string };

function applyPinStateDot(el: SVGCircleElement | null, color: string): void {
  if (!el) return;
  const isOff = color === "transparent" || color === "var(--color-black)";
  if (isOff) {
    el.setAttribute("fill", "var(--color-black)");
    el.removeAttribute("filter");
  } else {
    el.setAttribute("fill", color);
    el.setAttribute("filter", "url(#glow-red)");
  }
}

function applyDigitalPinFrame(
  frame: SVGRectElement | null,
  isSimulationRunning: boolean,
  isInput: boolean,
): void {
  if (!frame) return;
  const show = isSimulationRunning && isInput;
  frame.style.display = show ? "block" : "none";
  if (show) {
    frame.setAttribute("filter", "url(#glow-yellow)");
  } else {
    frame.removeAttribute("filter");
  }
}

function applyAnalogPinFrame(
  frame: SVGRectElement | null,
  show: boolean,
  usedAsAnalog: boolean,
): void {
  if (!frame) return;
  frame.style.display = show ? "block" : "none";
  if (show) {
    frame.setAttribute("filter", "url(#glow-yellow)");
  } else {
    frame.removeAttribute("filter");
  }
  if (frame instanceof SVGGraphicsElement) {
    frame.style.strokeDasharray = show && usedAsAnalog ? "3,2" : "";
  }
}

function applyAnalogPinClick(
  click: SVGRectElement | null,
  isInput: boolean,
  usedAsAnalog: boolean,
): void {
  if (!click || !(click instanceof HTMLElement)) return;
  const clickable = isInput || usedAsAnalog;
  click.style.pointerEvents = clickable ? "auto" : "none";
  click.style.cursor = clickable ? "pointer" : "default";
}

function applyLedVisual(
  el: SVGRectElement | null,
  active: boolean,
  activeColor: string,
  glowFilter: string,
): void {
  if (!el) return;
  if (active) {
    el.setAttribute("fill", activeColor);
    el.setAttribute("fill-opacity", "1");
    el.style.filter = `url(${glowFilter})`;
  } else {
    el.setAttribute("fill", "transparent");
    el.setAttribute("fill-opacity", "0");
    el.style.filter = "none";
  }
}

/** Middle of the drawing: a pin above it gets its label above, a pin below it gets it below. */
function drawingMiddle(svgEl: SVGSVGElement): number {
  const box = svgEl.viewBox?.baseVal;
  // the view box of a board SVG has a safe margin of 4 units on every side
  return box && box.height > 0 ? box.y + box.height / 2 : VIEWBOX_HEIGHT / 2;
}

function computeLabelPosition(bb: DOMRect, cy: number, middle: number): LabelRotateOpts {
  const padding = getComputedSpacingToken("--svg-label-padding");
  const fontSize = Number.parseFloat(getComputedTokenValue("--fs-label-sm"));
  if (cy < middle) {
    return {
      translateY: cy - bb.height / 2 - fontSize / 2 - padding,
      localX: -bb.width / 2 + padding,
      anchor: "start",
    };
  }
  return {
    translateY: cy + bb.height / 2 + fontSize / 2 + padding,
    localX: bb.width / 2 - padding,
    anchor: "end",
  };
}

function hideAllLabels(svgEl: SVGSVGElement): void {
  for (const n of svgEl.querySelectorAll('text[id^="pin-"][id$="-val"]')) {
    if (n instanceof SVGElement) n.setAttribute("style", "display: none;");
  }
}

interface SvgTextOpts {
  textValue: string;
  fill: string;
  showPWMValues: boolean;
  rotate?: LabelRotateOpts;
}

function ensureSvgText(
  svgEl: SVGSVGElement,
  id: string,
  x: number,
  y: number,
  opts: SvgTextOpts,
): void {
  const { textValue, fill, showPWMValues, rotate } = opts;
  let t = pinElement<SVGTextElement>(svgEl, id);
  if (t) {
    t.setAttribute("font-size", getComputedTokenValue("--fs-label-sm"));
    if (rotate) t.setAttribute("text-anchor", rotate.anchor);
  } else {
    t = document.createElementNS("http://www.w3.org/2000/svg", "text");
    t.setAttribute("id", id);
    t.setAttribute("text-anchor", rotate?.anchor ?? "middle");
    t.setAttribute("font-size", getComputedTokenValue("--fs-label-sm"));
    t.setAttribute("fill", fill);
    t.setAttribute("stroke", "var(--color-black)");
    t.setAttribute("stroke-width", "0.4");
    t.setAttribute("paint-order", "stroke");
    t.setAttribute("dominant-baseline", "middle");
    t.setAttribute("style", "pointer-events: none;");
    svgEl.appendChild(t);
    rememberElement(svgEl, id, t);
  }
  t.textContent = textValue;
  if (rotate) {
    t.setAttribute("transform", `translate(${x} ${rotate.translateY}) rotate(-90)`);
    t.setAttribute("x", String(rotate.localX));
    t.setAttribute("y", "0");
  } else {
    t.setAttribute("x", String(x));
    t.setAttribute("y", String(y));
    t.removeAttribute("transform");
  }
  t.style.display = textValue && showPWMValues ? "block" : "none";
}

function updateLabelForPin(
  svgEl: SVGSVGElement,
  stateElId: string,
  frameElId: string,
  labelId: string,
  pinValue: string,
  showPWMValues: boolean,
): void {
  const stateEl = pinElement<SVGCircleElement>(svgEl, stateElId);
  const frameEl = pinElement<SVGRectElement>(svgEl, frameElId);
  if (!stateEl && !frameEl) return;
  try {
    const refEl = (stateEl instanceof SVGGraphicsElement ? stateEl : frameEl) as SVGGraphicsElement | null;
    if (!refEl) return;
    const bb = refEl.getBBox();
    const cy = bb.y + bb.height / 2;
    const cx = bb.x + bb.width / 2;
    ensureSvgText(svgEl, labelId, cx, cy, {
      textValue: pinValue,
      fill: "var(--color-white)",
      showPWMValues,
      rotate: computeLabelPosition(bb, cy, drawingMiddle(svgEl)),
    });
  } catch {
    // ignore bbox errors
  }
}

/** Compute brightness for a pin considering the fade-out animation. */
function computeFadeBrightness(isHigh: boolean, turnedOffAt: number | undefined): number {
  if (isHigh) return 1;
  if (!turnedOffAt) return 0;
  const elapsed = Date.now() - turnedOffAt;
  return elapsed < FADE_OUT_MS ? 1 - elapsed / FADE_OUT_MS : 0;
}

/**
 * The synthetic indicator of an active pin: the data color of an active pin, darker by brightness. Not red,
 * because a HIGH pin is no error (style guide, rule 2); the pin logic and the levels are unchanged.
 */
function activePinColor(level: number): string {
  return `color-mix(in srgb, var(--color-data-pin-active) ${Math.round(level * 100)}%, var(--color-black))`;
}

/** Map a pin state + brightness to a color. */
function pinColorForState(state: PinState, pin: number, brightness: number): string {
  if (brightness <= 0) return "var(--color-black)";
  if (state.type === "digital") return activePinColor(brightness);
  if (isActivePwmPin(pin)) return activePinColor((state.value / 255) * brightness);
  if (state.value >= 255) return activePinColor(brightness);
  return "var(--color-black)";
}

// ─────────────────────────────────────────────────────────────────────────────

interface UsePinPollingEngineProps {
  overlayRef: React.RefObject<HTMLElement | null>;
  stateRef: React.MutableRefObject<{
    pinStates: PinState[];
    isSimulationRunning: boolean;
    txBlink: boolean;
    rxBlink: boolean;
    analogPins: number[];
    showPWMValues: boolean;
  }>;
  pinIsOnRef: React.MutableRefObject<Map<number, boolean>>;
  pinTurnedOffAtRef: React.MutableRefObject<Map<number, number>>;
}

type EngineState = UsePinPollingEngineProps["stateRef"]["current"];

/** What the last pass drew from; a frame whose inputs are all identical does no work at all. */
interface PassInputs {
  svgEl: SVGSVGElement;
  pinStates: PinState[];
  isSimulationRunning: boolean;
  txBlink: boolean;
  rxBlink: boolean;
  analogPins: number[];
  showPWMValues: boolean;
  scaleVersion: number;
}

function sameInputs(previous: PassInputs | null, svgEl: SVGSVGElement, state: EngineState, scaleVersion: number): boolean {
  return (
    previous !== null &&
    previous.svgEl === svgEl &&
    previous.pinStates === state.pinStates &&
    previous.isSimulationRunning === state.isSimulationRunning &&
    previous.txBlink === state.txBlink &&
    previous.rxBlink === state.rxBlink &&
    previous.analogPins === state.analogPins &&
    previous.showPWMValues === state.showPWMValues &&
    previous.scaleVersion === scaleVersion
  );
}

/** A pin that turned off fades out for FADE_OUT_MS; until then every frame draws a new brightness. */
function fadeInProgress(turnedOffAt: Map<number, number>): boolean {
  const now = Date.now();
  for (const at of turnedOffAt.values()) {
    if (now - at < FADE_OUT_MS) return true;
  }
  return false;
}

/**
 * The attribute values last written per element. An element is written only when its value changed, so a
 * running sketch that holds its pins costs no DOM writes. Stored per SVG: a new SVG starts empty.
 */
const writtenSignatures = new WeakMap<SVGSVGElement, Map<string, string>>();

function needsWrite(svgEl: SVGSVGElement, key: string, signature: string): boolean {
  let written = writtenSignatures.get(svgEl);
  if (!written) {
    written = new Map();
    writtenSignatures.set(svgEl, written);
  }
  if (written.get(key) === signature) return false;
  written.set(key, signature);
  return true;
}

const isInputMode = (state: PinState | undefined): boolean =>
  state !== undefined && (state.mode === "INPUT" || state.mode === "INPUT_PULLUP");

/**
 * Custom hook that keeps the SVG pins, LEDs and labels in step with the pin states. One animation frame loop
 * runs for as long as the board is mounted, but a frame whose inputs did not change (and with no LED fading
 * out) returns at once; a changed frame writes only the elements whose drawing changed. The font scale
 * is the one input that is not in `stateRef`: its changes arrive through the settings store.
 */
export function usePinPollingEngine({
  overlayRef,
  stateRef,
  pinIsOnRef,
  pinTurnedOffAtRef,
}: UsePinPollingEngineProps) {
  const lastInputs = useRef<PassInputs | null>(null);
  const fadeWasActive = useRef(false);
  const scaleVersion = useRef(0);
  const byPin = useRef<{ source: PinState[] | null; states: Map<number, PinState> }>({ source: null, states: new Map() });

  /** The pin states by pin number, rebuilt only when the store delivered a new array. */
  const pinStateMap = (pinStates: PinState[]): Map<number, PinState> => {
    if (byPin.current.source !== pinStates) {
      byPin.current = { source: pinStates, states: new Map(pinStates.map((state) => [state.pin, state])) };
    }
    return byPin.current.states;
  };

  /** Track LED fade-out state when a pin turns on/off. */
  const trackPinFadeState = (pin: number, isHigh: boolean) => {
    const wasOn = pinIsOnRef.current.get(pin) ?? false;
    if (wasOn !== isHigh) {
      pinIsOnRef.current.set(pin, isHigh);
      if (!isHigh) pinTurnedOffAtRef.current.set(pin, Date.now());
    }
  };

  /** Pin color with fade-out effect for OFF LEDs. */
  const getPinColor = (state: PinState | undefined, pin: number): string => {
    if (!state) return "transparent";
    const brightness = computeFadeBrightness(state.value > 0, pinTurnedOffAtRef.current.get(pin));
    return pinColorForState(state, pin, brightness);
  };

  /** Update a single digital pin element. */
  const updateDigitalPin = (svgEl: SVGSVGElement, pin: number, states: Map<number, PinState>, running: boolean) => {
    const pinState = states.get(pin);
    const isInput = isInputMode(pinState);
    trackPinFadeState(pin, !!(pinState && pinState.value > 0));
    const color = getPinColor(pinState, pin);
    if (!needsWrite(svgEl, `d${pin}`, `${color}|${running}|${isInput}`)) return;

    applyDigitalPinFrame(pinElement<SVGRectElement>(svgEl, `pin-${pin}-frame`), running, isInput);
    applyPinStateDot(pinElement<SVGCircleElement>(svgEl, `pin-${pin}-state`), color);
    const click = pinElement<SVGRectElement>(svgEl, `pin-${pin}-click`);
    if (click) {
      click.style.pointerEvents = isInput ? "auto" : "none";
      click.style.cursor = isInput ? "pointer" : "default";
    }
  };

  /** Update a single analog pin element: the SVG names it as the sketch does (`A0`…`A15`; on the ATtiny85 its number). */
  const updateAnalogPin = (
    svgEl: SVGSVGElement,
    { pin: pinNumber, name }: BoardPin,
    states: Map<number, PinState>,
    state: EngineState,
  ) => {
    const pinState = states.get(pinNumber);
    const isInput = isInputMode(pinState);
    trackPinFadeState(pinNumber, !!(pinState && pinState.value > 0));
    const usedAsAnalog = state.analogPins.includes(pinNumber);
    const color = getPinColor(pinState, pinNumber);
    const show = state.isSimulationRunning && (isInput || usedAsAnalog);
    if (!needsWrite(svgEl, `a${name}`, `${color}|${show}|${isInput}|${usedAsAnalog}`)) return;

    applyAnalogPinFrame(pinElement<SVGRectElement>(svgEl, `pin-${name}-frame`), show, usedAsAnalog);
    applyPinStateDot(pinElement<SVGCircleElement>(svgEl, `pin-${name}-state`), color);
    applyAnalogPinClick(pinElement<SVGRectElement>(svgEl, `pin-${name}-click`), isInput, usedAsAnalog);
  };

  /** Update all LEDs (ON, L, TX, RX). */
  const updateLEDs = (svgEl: SVGSVGElement, states: Map<number, PinState>, state: EngineState) => {
    const { isSimulationRunning, txBlink, rxBlink } = state;
    const ledBuiltinOn = (states.get(activeLedBuiltin())?.value ?? 0) > 0;
    const leds: Array<[string, boolean, string, string]> = [
      ["led-on", isSimulationRunning, "var(--color-led-green)", "#glow-green"],
      ["led-l", ledBuiltinOn, "var(--color-led-yellow)", "#glow-yellow"],
      ["led-tx", txBlink, "var(--color-led-yellow)", "#glow-yellow"],
      ["led-rx", rxBlink, "var(--color-led-yellow)", "#glow-yellow"],
    ];
    for (const [id, active, color, glow] of leds) {
      if (needsWrite(svgEl, id, String(active))) {
        applyLedVisual(pinElement<SVGRectElement>(svgEl, id), active, color, glow);
      }
    }
  };

  /** Update numeric labels for PWM and analog pins; a label is measured and written when its value or the font scale changed. */
  const updateLabels = (svgEl: SVGSVGElement, states: Map<number, PinState>, showPWMValues: boolean) => {
    if (!showPWMValues) {
      if (needsWrite(svgEl, "labels", "hidden")) hideAllLabels(svgEl);
      return;
    }
    const labelsWereHidden = needsWrite(svgEl, "labels", "shown");
    const refresh = (stateId: string, frameId: string, labelId: string, value: number | undefined) => {
      const valStr = value?.toString() ?? "";
      if (!needsWrite(svgEl, labelId, `${valStr}|${scaleVersion.current}`) && !labelsWereHidden) return;
      updateLabelForPin(svgEl, stateId, frameId, labelId, valStr, showPWMValues);
    };

    for (const pin of activePwmPins()) {
      refresh(`pin-${pin}-state`, `pin-${pin}-frame`, `pin-${pin}-val`, states.get(pin)?.value);
    }
    for (const analog of activeAnalogPins()) {
      refresh(`pin-${analog.name}-state`, `pin-${analog.name}-frame`, `pin-${analog.name}-val`, states.get(analog.pin)?.value);
    }
  };

  /** One frame: draws only if an input changed or an LED is still fading out. */
  const performFrame = () => {
    const svgEl = overlayRef.current?.querySelector("svg");
    if (!svgEl) return;
    const state = stateRef.current;
    const fading = fadeInProgress(pinTurnedOffAtRef.current);
    const unchanged = sameInputs(lastInputs.current, svgEl, state, scaleVersion.current);
    if (unchanged && !fading && !fadeWasActive.current) return;
    fadeWasActive.current = fading;
    lastInputs.current = { svgEl, ...state, scaleVersion: scaleVersion.current };

    const states = pinStateMap(state.pinStates);
    for (const { pin, analog } of activePins()) {
      if (!analog) updateDigitalPin(svgEl, pin, states, state.isSimulationRunning);
    }
    for (const analog of activeAnalogPins()) updateAnalogPin(svgEl, analog, states, state);
    updateLEDs(svgEl, states, state);
    updateLabels(svgEl, states, state.showPWMValues);
  };

  const frame = useEventCallback(performFrame);
  useEffect(() => {
    invalidateTokenCaches();
    const onScaleChange = () => {
      invalidateTokenCaches();
      scaleVersion.current += 1;
    };
    const unsubscribeScale = subscribeSetting(UI_FONT_SCALE_SETTING, onScaleChange);

    let frameId = 0;
    const loop = () => {
      frame();
      frameId = requestAnimationFrame(loop);
    };
    frame();
    frameId = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frameId);
      unsubscribeScale();
    };
  }, [frame]);
}
