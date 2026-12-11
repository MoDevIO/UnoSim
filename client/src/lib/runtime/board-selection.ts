import { BOARD_IDS, type BoardId, type BoardStatus } from "@shared/boards";
import type { RuntimeConfig } from "./runtime-config";
import { writeSetting, type SettingDefinition } from "@/lib/settings-store";

/** localStorage key of the board chosen in Tools → Board (plan P4.5). */
export const BOARD_PREFERENCE_KEY = "unoSelectedBoard";

export const isBoardId = (value: unknown): value is BoardId => typeof value === "string" && (BOARD_IDS as readonly string[]).includes(value);

type ConfigBoard = RuntimeConfig["boards"][number];

/** `planned` boards are not selectable; `preview` boards are, with a notice (plan P4.5). */
export const isSelectableBoard = (board: { readonly status: BoardStatus }): boolean => board.status !== "planned";

/** The board chosen in Tools → Board; an unknown stored value is no choice, `undefined` clears it. */
export const BOARD_PREFERENCE_SETTING: SettingDefinition<BoardId | undefined> = {
  key: BOARD_PREFERENCE_KEY,
  defaultValue: undefined,
  parse: (raw) => (isBoardId(raw) ? raw : undefined),
  serialize: (board) => board ?? null,
};

/** Stores the choice (`undefined` clears it); subscribers of the setting hear of it. */
export function storeBoardPreference(board: BoardId | undefined): void {
  writeSetting(BOARD_PREFERENCE_SETTING, board);
}

/**
 * The board of the next compile and run: the stored choice if the server offers
 * it and it is selectable, else the server's default board.
 */
export function selectBoard(config: Pick<RuntimeConfig, "boards" | "defaultBoard">, stored: BoardId | undefined): ConfigBoard | undefined {
  const chosen = stored === undefined ? undefined : config.boards.find((board) => board.id === stored && isSelectableBoard(board));
  return chosen ?? config.boards.find((board) => board.id === config.defaultBoard) ?? config.boards[0];
}
