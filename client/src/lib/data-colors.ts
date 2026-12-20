/**
 * Data category colors (style guide, section 2): they tell categories of data apart and never carry a status.
 * A status uses `status-semantics.ts`; a category never borrows a status token. Every class here reaches at
 * least 4.5:1 on the background.
 */

/** Serial direction of a pin: RX and TX are data, TX is no error. */
export const SERIAL_DIRECTION_CLASS = { RX: "text-data-rx", TX: "text-data-tx" } as const;

/** Pin modes in the I/O Registry: INPUT, OUTPUT, and the pull-up variants. */
export const PIN_MODE_CLASS = { input: "text-data-blue", output: "text-data-orange", other: "text-data-green" } as const;

/** Marks: a PWM-capable pin (~), a record seen only at run time, and a source line reference. */
export const DATA_MARK_CLASS = { pwm: "text-data-yellow", runtime: "text-data-yellow", sourceLine: "text-data-blue", pin: "text-data-cyan" } as const;

/** Debug messages: who sent them, over which protocol, and of which type. */
export const DEBUG_SENDER_TEXT_CLASS: Readonly<Record<string, string>> = { server: "text-data-blue", browser: "text-data-cyan", frontend: "text-data-green" };
export const DEBUG_SENDER_BADGE_CLASS: Readonly<Record<string, string>> = {
  server: "bg-data-blue-surface/20 text-data-blue",
  browser: "bg-data-cyan-surface/20 text-data-cyan",
  frontend: "bg-data-green-surface/20 text-data-green",
};
export const DEBUG_PROTOCOL_CLASS = { http: "text-data-orange", worker: "text-data-cyan", websocket: "text-data-purple" } as const;
export const DEBUG_FIELD_CLASS = { type: "text-data-yellow", typeBadge: "bg-data-yellow-surface/10 text-data-yellow", timestamp: "text-data-cyan" } as const;

/** File types in the sketch tabs. */
export const FILE_TYPE_CLASS = { sketch: "text-data-teal", header: "text-data-purple" } as const;
