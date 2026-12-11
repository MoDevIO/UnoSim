import { describe, expect, it } from "vitest";
import {
  decorateBoardOverlay,
  interactiveTarget,
  isActivationKey,
  pinOfClickArea,
} from "@/lib/board-accessibility";

function overlay(): HTMLElement {
  const root = document.createElement("div");
  root.innerHTML = `<svg>
    <rect id="pin-13-click" /><rect id="pin-20-sda-click" /><rect id="pin-A0-click" /><rect id="reset-click" /><rect id="other" />
  </svg>`;
  return root;
}

describe("pinOfClickArea", () => {
  it("reads digital pins and the SDA/SCL duplicates", () => {
    const root = overlay();
    expect(pinOfClickArea(root.querySelector("#pin-13-click")!)).toBe(13);
    expect(pinOfClickArea(root.querySelector("#pin-20-sda-click")!)).toBe(20);
    expect(pinOfClickArea(root.querySelector("#other")!)).toBeUndefined();
  });
});

describe("decorateBoardOverlay", () => {
  it("makes pins and reset focusable buttons with a name that includes the pin and its state", () => {
    const root = overlay();

    decorateBoardOverlay(root, "uno", [{ pin: 13, mode: "OUTPUT", value: 1 }], false);

    const pin = root.querySelector("#pin-13-click")!;
    expect(pin.getAttribute("role")).toBe("button");
    expect(pin.getAttribute("tabindex")).toBe("0");
    expect(pin.getAttribute("aria-label")).toBe("Pin 13, OUTPUT, 1");
    expect(pin.hasAttribute("aria-disabled")).toBe(false);
    const reset = root.querySelector("#reset-click")!;
    expect(reset.getAttribute("aria-label")).toBe("Reset");
    expect(reset.getAttribute("tabindex")).toBe("0");
    expect(root.querySelector("#other")!.hasAttribute("role")).toBe(false);
  });

  it("names a digital input level and a pin without state", () => {
    const root = overlay();

    decorateBoardOverlay(root, "uno", [{ pin: 13, mode: "INPUT", value: 1 }], false);
    expect(root.querySelector("#pin-13-click")!.getAttribute("aria-label")).toBe("Pin 13, INPUT, HIGH");
    expect(root.querySelector("#pin-20-sda-click")!.getAttribute("aria-label")).toMatch(/^Pin /);
  });

  it("marks everything disabled while the controls are locked, and enabled again afterwards", () => {
    const root = overlay();

    decorateBoardOverlay(root, "uno", [], true);
    const pin = root.querySelector("#pin-13-click")!;
    expect(pin.getAttribute("aria-disabled")).toBe("true");
    expect(pin.getAttribute("tabindex")).toBe("-1");

    decorateBoardOverlay(root, "uno", [], false);
    expect(pin.hasAttribute("aria-disabled")).toBe(false);
    expect(pin.getAttribute("tabindex")).toBe("0");
  });
});

describe("keyboard activation", () => {
  it("finds the pin or reset element of an event target, also from a child", () => {
    const root = overlay();
    const child = document.createElementNS("http://www.w3.org/2000/svg", "title");
    root.querySelector("#pin-13-click")!.append(child);

    expect(interactiveTarget(child)?.id).toBe("pin-13-click");
    expect(interactiveTarget(root.querySelector("#reset-click"))?.id).toBe("reset-click");
    expect(interactiveTarget(root.querySelector("#other"))).toBeNull();
    expect(interactiveTarget(null)).toBeNull();
  });

  it("treats Enter and Space as activation, nothing else", () => {
    expect(isActivationKey("Enter")).toBe(true);
    expect(isActivationKey(" ")).toBe(true);
    expect(isActivationKey("Tab")).toBe(false);
    expect(isActivationKey("a")).toBe(false);
  });
});
