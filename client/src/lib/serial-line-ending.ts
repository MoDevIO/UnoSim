import { readSetting, writeSetting, type SettingDefinition } from "@/lib/settings-store";

/** Line endings of the Arduino IDE serial monitor; the IDE appends the chosen one to everything it sends. */
export const SERIAL_LINE_ENDINGS = [
  { id: "none", label: "No line ending", suffix: "" },
  { id: "lf", label: "Newline", suffix: "\n" },
  { id: "cr", label: "Carriage return", suffix: "\r" },
  { id: "crlf", label: "Both NL & CR", suffix: "\r\n" },
] as const;

export type SerialLineEndingId = (typeof SERIAL_LINE_ENDINGS)[number]["id"];

export const SERIAL_LINE_ENDING_KEY = "unoSerialLineEnding";
export const DEFAULT_SERIAL_LINE_ENDING: SerialLineEndingId = "lf";

export function isSerialLineEndingId(value: unknown): value is SerialLineEndingId {
  return SERIAL_LINE_ENDINGS.some((ending) => ending.id === value);
}

/** The serial monitor's line ending; an unknown stored value counts as the default. */
const SERIAL_LINE_ENDING_SETTING: SettingDefinition<SerialLineEndingId> = {
  key: SERIAL_LINE_ENDING_KEY,
  defaultValue: DEFAULT_SERIAL_LINE_ENDING,
  parse: (raw) => (isSerialLineEndingId(raw) ? raw : DEFAULT_SERIAL_LINE_ENDING),
  serialize: (id) => id,
};

export function getSerialLineEndingId(): SerialLineEndingId {
  return readSetting(SERIAL_LINE_ENDING_SETTING);
}

/** When storage is blocked the choice lasts only until the page is reloaded. */
export function setSerialLineEndingId(id: SerialLineEndingId): void {
  writeSetting(SERIAL_LINE_ENDING_SETTING, id);
}

/** The text appended to what the serial monitor sends, as chosen in the settings. */
export function getSerialLineEnding(): string {
  const id = getSerialLineEndingId();
  return SERIAL_LINE_ENDINGS.find((ending) => ending.id === id)?.suffix ?? "";
}
