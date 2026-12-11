// font-scale-utils.ts - Utility functions for global font scale management
import { Logger } from "@shared/logger";
import { readSetting, writeSetting, type SettingDefinition } from "@/lib/settings-store";

const logger = new Logger("FontScaleUtils");

export const FONT_SCALES = [
  { label: "S", value: 0.875, px: 12 },
  { label: "M", value: 1, px: 14 },
  { label: "L", value: 1.125, px: 16 },
  { label: "XL", value: 1.25, px: 18 },
  { label: "XXL", value: 1.5, px: 20 },
  { label: "XXXL", value: 1.75, px: 24 },
] as const;

export const DEFAULT_FONT_SCALE = 1;

/** The UI font scale factor, stored as a plain number ("1.125"); an unreadable value counts as the default. */
export const UI_FONT_SCALE_SETTING: SettingDefinition<number> = {
  key: "unoFontScale",
  defaultValue: DEFAULT_FONT_SCALE,
  parse: (raw) => {
    const parsed = Number.parseFloat(raw);
    return Number.isNaN(parsed) ? DEFAULT_FONT_SCALE : parsed;
  },
  serialize: String,
};

export function getCurrentFontScale(): number {
  return readSetting(UI_FONT_SCALE_SETTING);
}

/** Sets the CSS variable the whole UI scales with. */
export function applyFontScale(scale: number): void {
  try {
    document.documentElement.style.setProperty("--ui-font-scale", String(scale));
  } catch (e) {
    logger.error(`Failed to apply font scale: ${String(e)}`);
  }
}

/** Applies and stores the scale; the CSS variable is set before subscribers re-measure the layout. */
export function setFontScale(scale: number): void {
  applyFontScale(scale);
  writeSetting(UI_FONT_SCALE_SETTING, scale);
}

export function increaseFontScale(): boolean {
  const current = getCurrentFontScale();
  const currentIndex = FONT_SCALES.findIndex((s) => Math.abs(s.value - current) < 0.01);
  
  if (currentIndex === -1) {
    // If current scale is not in the list, find the next larger one
    const next = FONT_SCALES.find((s) => s.value > current);
    if (next) {
      setFontScale(next.value);
      return true;
    }
    return false;
  }
  
  if (currentIndex >= FONT_SCALES.length - 1) {
    // Already at maximum
    return false;
  }
  
  setFontScale(FONT_SCALES[currentIndex + 1].value);
  return true;
}

export function decreaseFontScale(): boolean {
  const current = getCurrentFontScale();
  const currentIndex = FONT_SCALES.findIndex((s) => Math.abs(s.value - current) < 0.01);
  
  if (currentIndex === -1) {
    // If current scale is not in the list, find the next smaller one
    const prev = [...FONT_SCALES].reverse().find((s) => s.value < current);
    if (prev) {
      setFontScale(prev.value);
      return true;
    }
    return false;
  }
  
  if (currentIndex <= 0) {
    // Already at minimum
    return false;
  }
  
  setFontScale(FONT_SCALES[currentIndex - 1].value);
  return true;
}
