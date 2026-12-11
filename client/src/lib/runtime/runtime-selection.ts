import { RUNTIME_KINDS, type RuntimeKind } from "@shared/boards";
import { writeSetting, type SettingDefinition } from "@/lib/settings-store";

/** localStorage key of the user's choice in File → Settings → "Simulation engine". */
export const ENGINE_PREFERENCE_KEY = "unoSimulationEngine";

/** Names in the settings dialog (the interface stays English). */
export const ENGINE_LABELS: Readonly<Record<RuntimeKind, string>> = {
  browser: "Emulation",
  "host-mock": "Legacy",
};

export const isRuntimeKind = (value: unknown): value is RuntimeKind =>
  typeof value === "string" && (RUNTIME_KINDS as readonly string[]).includes(value);

export interface RuntimeSelectionInput {
  /** Backends the server offers (`/api/config`). */
  readonly offered: readonly RuntimeKind[];
  /** Runtimes the selected board supports (board catalog). */
  readonly boardRuntimes: readonly RuntimeKind[];
  /** The user's stored choice, if any. */
  readonly userChoice?: RuntimeKind;
  /** The server's default (`runtime.default`). */
  readonly serverDefault: RuntimeKind;
}

/** Runtimes that are both offered by the server and supported by the board, in the order the server lists them. */
export function usableRuntimes({ offered, boardRuntimes }: Pick<RuntimeSelectionInput, "offered" | "boardRuntimes">): RuntimeKind[] {
  return offered.filter((kind) => boardRuntimes.includes(kind));
}

/**
 * The runtime of the next run (plan P3.1): the user's choice if the server
 * offers it and the board supports it, else the server default under the same
 * conditions, else the first usable one. `undefined` when nothing is usable.
 */
export function selectRuntime(input: RuntimeSelectionInput): RuntimeKind | undefined {
  const usable = usableRuntimes(input);
  if (input.userChoice !== undefined && usable.includes(input.userChoice)) return input.userChoice;
  if (usable.includes(input.serverDefault)) return input.serverDefault;
  return usable[0];
}

/** The engine chosen in the settings; an unknown stored value is no choice, `undefined` clears it. */
export const ENGINE_PREFERENCE_SETTING: SettingDefinition<RuntimeKind | undefined> = {
  key: ENGINE_PREFERENCE_KEY,
  defaultValue: undefined,
  parse: (raw) => (isRuntimeKind(raw) ? raw : undefined),
  serialize: (kind) => kind ?? null,
};

/** Stores the choice (`undefined` clears it); subscribers of the setting hear of it. */
export function storeEnginePreference(kind: RuntimeKind | undefined): void {
  writeSetting(ENGINE_PREFERENCE_SETTING, kind);
}
