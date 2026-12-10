import type { BoardId } from "@shared/boards";
import { boardPinLabel } from "@shared/board-pins";
import { analogChannelPin } from "@/lib/active-board";

/** What the label of a pin says about its state. */
export interface BoardPinStateLike {
  readonly pin: number;
  readonly mode: "INPUT" | "OUTPUT" | "INPUT_PULLUP";
  readonly value: number;
}

const PIN_SELECTOR = '[id^="pin-"][id$="-click"]';
const RESET_SELECTOR = "#reset-click";

/** The pin number of a click area id, including the Mega's duplicate SDA/SCL sockets (`pin-20-sda-click`). */
export function pinOfClickArea(element: Element): number | undefined {
  const digital = /^pin-(\d+)(?:-(?:sda|scl))?-click$/.exec(element.id);
  if (digital) return Number.parseInt(digital[1], 10);
  const analog = /^pin-A(\d+)-click$/.exec(element.id);
  return analog ? analogChannelPin(Number.parseInt(analog[1], 10)) : undefined;
}

/** The interactive element (pin or reset) an event target is part of, if any. */
export function interactiveTarget(target: EventTarget | null): Element | null {
  return target instanceof Element ? target.closest(`${PIN_SELECTOR}, ${RESET_SELECTOR}`) : null;
}

function describeLevel(state: BoardPinStateLike): string {
  if (state.mode === "OUTPUT" || state.value > 1) return String(state.value);
  return state.value > 0 ? "HIGH" : "LOW";
}

function describePin(board: BoardId, pin: number, state: BoardPinStateLike | undefined): string {
  const name = boardPinLabel(board, pin);
  if (!state) return `Pin ${name}`;
  const level = describeLevel(state);
  return `Pin ${name}, ${state.mode}, ${level}`;
}

/**
 * Makes the pins and the reset button of the overlay SVG operable by keyboard and readable by screen readers:
 * focusable buttons with a name that includes the pin and its state, `aria-disabled` while controls are locked.
 * Safe to call again after every state change; it only sets attributes.
 */
export function decorateBoardOverlay(
  root: ParentNode,
  board: BoardId,
  pinStates: readonly BoardPinStateLike[],
  controlsDisabled: boolean,
): void {
  const byPin = new Map(pinStates.map((state) => [state.pin, state]));
  for (const element of root.querySelectorAll(`${PIN_SELECTOR}, ${RESET_SELECTOR}`)) {
    const pin = element.id === "reset-click" ? undefined : pinOfClickArea(element);
    element.setAttribute("role", "button");
    element.setAttribute("tabindex", controlsDisabled ? "-1" : "0");
    element.setAttribute("aria-label", pin === undefined ? "Reset" : describePin(board, pin, byPin.get(pin)));
    if (controlsDisabled) element.setAttribute("aria-disabled", "true");
    else element.removeAttribute("aria-disabled");
  }
}

/** Enter and Space activate the focused pin or reset button, like a click. */
export function isActivationKey(key: string): boolean {
  return key === "Enter" || key === " ";
}
