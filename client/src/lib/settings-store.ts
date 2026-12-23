import { useCallback, useSyncExternalStore } from "react";
import { safeStorage } from "@/lib/safe-storage";
import { DEFAULT_BOARD_COLOR } from "@/lib/board-color";
import {
  DEFAULT_EXPERIMENTAL_WORKSPACE_LAYOUT,
  EXPERIMENTAL_WORKSPACE_COLUMNS_KEY,
  EXPERIMENTAL_WORKSPACE_LAYOUT_KEY,
  parseWorkspaceColumnVisibility,
  type WorkspaceColumnVisibility,
} from "@/lib/experimental-workspace-layout";
import {
  TUTOR_CONFIGURED_DIFFICULTY_STORAGE_KEY,
  TUTOR_DEFAULT_DIFFICULTY,
  tutorDifficultySchema,
  type TutorDifficulty,
} from "@shared/tutor";
import { DEFAULT_TUTOR_PROVIDER, isTutorProviderId, type TutorProviderId } from "@shared/tutor-providers";

/**
 * One persisted setting: its localStorage key, the value used while nothing (or nothing valid) is
 * stored, and how the stored string maps to the value. `serialize` returning null removes the key.
 */
export interface SettingDefinition<T> {
  readonly key: string;
  readonly defaultValue: T;
  readonly parse: (raw: string) => T;
  readonly serialize: (value: T) => string | null;
}

/** A setting stored as "1" (on) and "0" (off); any other stored value counts as off. */
function flagSetting(key: string, defaultValue: boolean): SettingDefinition<boolean> {
  return { key, defaultValue, parse: (raw) => raw === "1", serialize: (value) => (value ? "1" : "0") };
}

export const DEBUG_MODE_SETTING = flagSetting("unoDebugMode", false);
export const PIN_MONITOR_VISIBLE_SETTING = flagSetting("unoPinMonitorVisible", false);
export const SHOW_COMPILE_OUTPUT_SETTING = flagSetting("unoShowCompileOutput", true);
/** The analog pin dialog applies each value change at once; off: only on Confirm. */
export const ANALOG_AUTO_APPLY_SETTING = flagSetting("unoAnalogAutoApply", true);
export const EXPERIMENTAL_WORKSPACE_LAYOUT_SETTING = flagSetting(
  EXPERIMENTAL_WORKSPACE_LAYOUT_KEY,
  DEFAULT_EXPERIMENTAL_WORKSPACE_LAYOUT,
);

export const WORKSPACE_COLUMNS_SETTING: SettingDefinition<WorkspaceColumnVisibility> = {
  key: EXPERIMENTAL_WORKSPACE_COLUMNS_KEY,
  defaultValue: parseWorkspaceColumnVisibility(null),
  parse: parseWorkspaceColumnVisibility,
  serialize: (value) => JSON.stringify(value),
};

/** The board colour as chosen in the settings; the board itself still sanitizes it before use. */
export const BOARD_COLOR_SETTING: SettingDefinition<string> = {
  key: "unoBoardColor",
  defaultValue: DEFAULT_BOARD_COLOR,
  parse: (raw) => raw || DEFAULT_BOARD_COLOR,
  serialize: (value) => value,
};

/**
 * The toast lifetime in ms, Infinity for "infinite" (never hide); undefined until the learner picks
 * one, so a toast's own duration still applies.
 */
export const TOAST_DURATION_SETTING: SettingDefinition<number | undefined> = {
  key: "unoToastDuration",
  defaultValue: undefined,
  parse: (raw) => {
    if (raw === "infinite") return Infinity;
    const ms = Number.parseInt(raw, 10);
    return Number.isNaN(ms) ? undefined : ms;
  },
  serialize: (value) => {
    if (value === undefined) return null;
    return value === Infinity ? "infinite" : String(value);
  },
};

/** Whether the Tutor plans by the aspects of the sketch; on until switched off. */
export const TUTOR_ASPECT_PLANNING_SETTING: SettingDefinition<boolean> = {
  key: "unoTutorAspectPlanning",
  defaultValue: true,
  parse: (raw) => raw !== "off",
  serialize: (value) => (value ? "on" : "off"),
};

/** The chosen Tutor provider (ADR 0013); its key is never stored. */
export const TUTOR_PROVIDER_SETTING: SettingDefinition<TutorProviderId> = {
  key: "unoTutorProvider",
  defaultValue: DEFAULT_TUTOR_PROVIDER,
  parse: (raw) => (isTutorProviderId(raw) ? raw : DEFAULT_TUTOR_PROVIDER),
  serialize: String,
};

export const TUTOR_DIFFICULTY_SETTING: SettingDefinition<TutorDifficulty> = {
  key: TUTOR_CONFIGURED_DIFFICULTY_STORAGE_KEY,
  defaultValue: TUTOR_DEFAULT_DIFFICULTY,
  parse: (raw) => {
    const parsed = tutorDifficultySchema.safeParse(Number(raw));
    return parsed.success ? parsed.data : TUTOR_DEFAULT_DIFFICULTY;
  },
  serialize: String,
};

/** The last written strings; read while localStorage is blocked or refused the last write, so a choice lasts until reload. */
const memoryValues = new Map<string, string | null>();
/** Keys whose last write localStorage refused (blocked or full). */
const unsavedKeys = new Set<string>();
const listeners = new Map<string, Set<() => void>>();
const parsedCache = new WeakMap<object, { raw: string | null; value: unknown }>();

function readRaw(key: string): string | null {
  if (unsavedKeys.has(key)) return memoryValues.get(key) ?? null;
  try {
    const storage = safeStorage();
    if (storage) return storage.getItem(key);
  } catch {
    // Storage may be disabled; fall back to the value kept in memory.
  }
  return memoryValues.get(key) ?? null;
}

function writeRaw(key: string, raw: string | null): void {
  memoryValues.set(key, raw);
  try {
    const storage = safeStorage();
    if (!storage) throw new Error("localStorage is not available");
    if (raw === null) storage.removeItem(key);
    else storage.setItem(key, raw);
    unsavedKeys.delete(key);
  } catch {
    unsavedKeys.add(key);
  }
}

function parseRaw<T>(definition: SettingDefinition<T>, raw: string | null): T {
  if (raw === null) return definition.defaultValue;
  try {
    return definition.parse(raw);
  } catch {
    return definition.defaultValue;
  }
}

/** The current value; the same object as long as the stored string is unchanged (a stable React snapshot). */
export function readSetting<T>(definition: SettingDefinition<T>): T {
  const raw = readRaw(definition.key);
  const cached = parsedCache.get(definition);
  if (cached?.raw === raw) return cached.value as T;
  const value = parseRaw(definition, raw);
  parsedCache.set(definition, { raw, value });
  return value;
}

export function writeSetting<T>(definition: SettingDefinition<T>, value: T): void {
  writeRaw(definition.key, definition.serialize(value));
  for (const listener of listeners.get(definition.key) ?? []) listener();
}

/** Calls `listener` with the new value after every write and after a change in another tab. */
export function subscribeSetting<T>(definition: SettingDefinition<T>, listener: (value: T) => void): () => void {
  const notify = () => listener(readSetting(definition));
  const keyListeners = listeners.get(definition.key) ?? new Set<() => void>();
  listeners.set(definition.key, keyListeners);
  keyListeners.add(notify);
  // `key` is null when another tab cleared the whole storage.
  const onStorage = (event: StorageEvent) => {
    if (event.key === definition.key || event.key === null) notify();
  };
  globalThis.addEventListener?.("storage", onStorage);
  return () => {
    keyListeners.delete(notify);
    globalThis.removeEventListener?.("storage", onStorage);
  };
}

/** The value of a setting, re-rendering whenever it is written here or in another tab. */
export function useSetting<T>(definition: SettingDefinition<T>): T {
  const subscribe = useCallback((onChange: () => void) => subscribeSetting(definition, onChange), [definition]);
  const read = useCallback(() => readSetting(definition), [definition]);
  return useSyncExternalStore(subscribe, read, () => definition.defaultValue);
}
