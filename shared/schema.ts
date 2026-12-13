import { z } from "./zod";
import type { PinMode } from "./types/arduino.types";
import { INPUT_LIMITS, isSafeHeaderName } from "./input-limits";
import { boardIdSchema, findBoardByFqbn } from "./boards";
import { boundedArray } from "./bounded-array";
import { projectLibrariesSchema } from "./library-requirements";
import { normalizeSourcePath } from "./source-project";
import type { SourceLocation } from "./source-project";

// The read-only default sketch served by GET /api/sketches
export interface Sketch {
  id: string;
  name: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

const serialPortSchema = z.number().check(z.int(), z.minimum(0), z.maximum(INPUT_LIMITS.webSocket.maxSerialPort));

const compilerHeaderSchema = z.strictObject({
  name: z.string().check(z.refine(
    (name) => {
      if (name.length > INPUT_LIMITS.compile.maxHeaderNameChars) return false;
      const normalized = normalizeSourcePath(name);
      return normalized?.split("/").every(isSafeHeaderName) === true;
    },
    "Header name must be a safe relative POSIX path",
  )),
  content: z.string().check(z.maxLength(INPUT_LIMITS.compile.maxHeaderContentChars)),
});

export function rejectEntryHeaderCollision(
  data: { entryFile?: string; headers?: Array<{ name: string }> },
  ctx: z.core.$RefinementCtx,
): void {
  const entryPath = normalizeSourcePath(data.entryFile ?? "sketch.ino");
  if (!entryPath || !data.headers) return;

  data.headers.forEach((header, index) => {
    if (normalizeSourcePath(header.name) === entryPath) {
      ctx.addIssue({
        code: "custom",
        path: ["headers", index, "name"],
        message: "Header path must not collide with the entry file",
      });
    }
  });
}

/** The deprecated `fqbn` must be the FQBN of a catalog board and, with a `board`, the FQBN of that board. */
function rejectFqbnOfAnotherBoard(data: { board?: string; fqbn?: string }, ctx: z.core.$RefinementCtx): void {
  if (data.fqbn === undefined) return;
  const owner = findBoardByFqbn(data.fqbn);
  if (!owner) {
    ctx.addIssue({ code: "custom", path: ["fqbn"], message: "fqbn is not the FQBN of a known board" });
  } else if (data.board !== undefined && owner.id !== data.board) {
    ctx.addIssue({ code: "custom", path: ["fqbn"], message: "fqbn does not belong to the selected board" });
  }
}

const entryFileSchema = z.optional(z.string().check(z.refine(
  (entryFile) => normalizeSourcePath(entryFile) !== undefined,
  "Entry file must be a safe relative POSIX path",
)));

const projectHeadersSchema = z.optional(
  boundedArray(compilerHeaderSchema, INPUT_LIMITS.compile.maxHeaders).check(z.refine(
    (headers) =>
      new Set(headers.map((header) => header.name.toLowerCase())).size ===
      headers.length,
    "Header names must be unique",
  )),
);

/**
 * The project files of a request besides `code` (the entry file): compile and Tutor see the same
 * project. Requests with these fields also need `rejectEntryHeaderCollision`.
 */
export const projectFilesRequestFields = {
  entryFile: entryFileSchema,
  headers: projectHeadersSchema,
};

/** Runtime contract for the public REST compiler endpoint. */
export const compileRequestSchema = z.strictObject({
    code: z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxCodeChars)),
    ...projectFilesRequestFields,
    board: z.optional(boardIdSchema),
    /** Deprecated: allowed only together with (or instead of) the board it belongs to. */
    fqbn: z.optional(z.string().check(z.minLength(1), z.maxLength(INPUT_LIMITS.compile.maxFqbnChars))),
    /** Direct project library requirements with exact versions (SSOT Libraries §4). */
    libraries: z.optional(projectLibrariesSchema),
  })
  .check(z.superRefine(rejectEntryHeaderCollision), z.superRefine(rejectFqbnOfAnotherBoard));

/**
 * Canonical WebSocket message type identifiers.
 *
 * Use this constant instead of inline string literals when constructing
 * messages. The literal type narrowing (via `as const`) keeps the
 * discriminated union in `wsMessageSchema` fully type-safe.
 *
 * Example:  sendMessageToClient(ws, { type: WSMessageType.SERIAL_OUTPUT, data })
 */
export const WSMessageType = {
  SERIAL_OUTPUT: "serial_output",
  SERIAL_INPUT: "serial_input",
  START_SIMULATION: "start_simulation",
  PAUSE_SIMULATION: "pause_simulation",
  RESUME_SIMULATION: "resume_simulation",
  STOP_SIMULATION: "stop_simulation",
  CODE_CHANGED: "code_changed",
  COMPILATION_ERROR: "compilation_error",
  COMPILATION_STATUS: "compilation_status",
  SIMULATION_STATUS: "simulation_status",
  HANDSHAKE: "handshake",
  PIN_STATE: "pin_state",
  PIN_STATE_BATCH: "pin_state_batch",
  SET_PIN_VALUE: "set_pin_value",
  IO_REGISTRY: "io_registry",
  SIM_TELEMETRY: "sim_telemetry",
  OPERATION_ERROR: "operation_error",
} as const;

const loopContextSchema = z.optional(z.object({
  variable: z.string(),
  operator: z.string(),
  limit: z.number(),
  startLine: z.number(),
  endLine: z.number(),
}));

const pinStateSchema = {
  pin: z.number(),
  stateType: z.enum(["mode", "value", "pwm"]),
  value: z.number(),
};

// WebSocket message types
const wsMessageUnion = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("serial_output"),
    data: z.string(),
    isComplete: z.optional(z.boolean()),
    /** Hardware serial port: 0 = `Serial` (the default), 1–3 = `Serial1`–`Serial3` (Mega 2560). */
    port: z.optional(serialPortSchema),
  }),
  z.strictObject({
    type: z.literal("serial_input"),
    data: z.string().check(z.maxLength(INPUT_LIMITS.webSocket.maxSerialInputChars)),
    port: z.optional(serialPortSchema),
  }),
  z.strictObject({
    type: z.literal("start_simulation"),
    timeout: z.optional(z.number().check(
      z.int(),
      z.minimum(INPUT_LIMITS.simulation.minTimeoutSeconds),
      z.maximum(INPUT_LIMITS.simulation.maxTimeoutSeconds),
    )),
    code: z.optional(z.string().check(z.maxLength(INPUT_LIMITS.compile.maxCodeChars))),
    entryFile: entryFileSchema,
    headers: projectHeadersSchema,
  }),
  z.strictObject({
    type: z.literal("pause_simulation"),
  }),
  z.strictObject({
    type: z.literal("resume_simulation"),
  }),
  z.strictObject({
    type: z.literal("stop_simulation"),
  }),
  z.strictObject({
    type: z.literal("code_changed"),
  }),
  z.object({
    type: z.literal("compilation_error"),
    data: z.string(),
  }),
  z.object({
    type: z.literal("compilation_status"),
    arduinoCliStatus: z.optional(z.enum(["idle", "compiling", "success", "error"])),
    workerIndex: z.optional(z.number().check(z.int(), z.minimum(0))),
    workerTotal: z.optional(z.number().check(z.int(), z.minimum(1))),
    message: z.optional(z.string()),
  }),
  z.object({
    type: z.literal("simulation_status"),
    status: z.enum(["running", "stopped", "paused", "queued"]),
  }),
  z.object({
    type: z.literal("handshake"),
    testRunId: z.string(),
    protocolVersion: z.optional(z.string()),
  }),
  z.object({
    type: z.literal("pin_state"),
    ...pinStateSchema,
  }),
  z.object({
    type: z.literal("pin_state_batch"),
    states: z.array(z.object(pinStateSchema)),
    timestamp: z.number(),
  }),
  z.strictObject({
    type: z.literal("set_pin_value"),
    pin: z.number().check(
      z.int(),
      z.minimum(INPUT_LIMITS.simulation.minPin),
      z.maximum(INPUT_LIMITS.simulation.maxPin),
    ),
    value: z.number().check(
      z.int(),
      z.minimum(0),
      z.maximum(INPUT_LIMITS.simulation.maxPinValue),
    ),
  }),
  z.object({
    type: z.literal("io_registry"),
    registry: z.array(
      z.object({
        pin: z.string(),
        defined: z.boolean(),
        pinMode: z.optional(z.number()),
        definedAt: z.optional(z.object({
          line: z.number(),
          loopContext: loopContextSchema,
        })),
        usedAt: z.optional(z.array(
          z.object({
            line: z.number(),
            operation: z.string(),
            loopContext: loopContextSchema,
          }),
        )),
      }),
    ),
    baudrate: z.optional(z.number()),
    reason: z.optional(z.string()),
  }),
  z.object({
    type: z.literal("sim_telemetry"),
    metrics: z.object({
      timestamp: z.number(),
      intendedPinChangesPerSecond: z.number(),
      actualPinChangesPerSecond: z.number(),
      droppedPinChangesPerSecond: z.number(),
      batchesPerSecond: z.number(),
      avgStatesPerBatch: z.number(),
      serialOutputPerSecond: z.number(),
      serialBytesPerSecond: z.number(),
      serialBytesTotal: z.number(),
      serialIntendedBytesPerSecond: z.number(),
      serialDroppedBytesPerSecond: z.number(),
    }),
  }),
  z.strictObject({
    type: z.literal("operation_error"),
    operation: z.enum(["compile", "start_simulation"]),
    // Keep operation-error codes open so newer server versions can be
    // forwarded by clients without requiring a schema release first.
    code: z.string().check(z.minLength(1)),
    message: z.string(),
    retryAfter: z.optional(z.number().check(z.int(), z.positive())),
  }),
]);

function refineWsMessage(data: { type: string; entryFile?: string; headers?: Array<{ name: string }> }, ctx: z.core.$RefinementCtx): void {
  if (data.type === "start_simulation") {
    rejectEntryHeaderCollision(data, ctx);
  }
}

export const wsMessageSchema = wsMessageUnion.check(z.superRefine(refineWsMessage));

export type WSMessage = z.infer<typeof wsMessageSchema>;

const CLIENT_TO_SERVER_MESSAGE_TYPES = [
  WSMessageType.SERIAL_INPUT,
  WSMessageType.START_SIMULATION,
  WSMessageType.PAUSE_SIMULATION,
  WSMessageType.RESUME_SIMULATION,
  WSMessageType.STOP_SIMULATION,
  WSMessageType.CODE_CHANGED,
  WSMessageType.SET_PIN_VALUE,
] as const;

type ClientToServerMessageType = (typeof CLIENT_TO_SERVER_MESSAGE_TYPES)[number];

/** Messages the browser is allowed to send to the simulation server. */
export type ClientToServerWSMessage = Extract<
  WSMessage,
  { type: ClientToServerMessageType }
>;

/** Messages emitted by the simulation server and consumed by the browser. */
export type ServerToClientWSMessage = Exclude<
  WSMessage,
  ClientToServerWSMessage
>;

const isClientToServerType = (type: unknown): boolean =>
  (CLIENT_TO_SERVER_MESSAGE_TYPES as readonly unknown[]).includes(type);

/**
 * The members of the message union that travel in one direction. The direction comes first: a message
 * of the other direction is refused by its type alone and none of its content is validated. Parsing the
 * whole union and checking the direction afterwards let a client send server events with large arrays
 * (a 256 KiB message of empty `pin_state_batch` entries gave 240 000 issues and about 100 MiB of heap).
 */
function membersOfDirection(clientToServer: boolean) {
  return wsMessageUnion.def.options.filter(
    (member) => isClientToServerType(member.shape.type.def.values[0]) === clientToServer,
  );
}

/** Messages the browser is allowed to send to the simulation server. */
export const clientToServerWSMessageSchema = z.discriminatedUnion("type", membersOfDirection(true) as unknown as typeof wsMessageUnion.def.options)
  .check(z.superRefine(refineWsMessage)) as unknown as z.ZodMiniType<ClientToServerWSMessage>;

/** Messages emitted by the simulation server and consumed by the browser. */
export const serverToClientWSMessageSchema = z.discriminatedUnion("type", membersOfDirection(false) as unknown as typeof wsMessageUnion.def.options)
  .check(z.superRefine(refineWsMessage)) as unknown as z.ZodMiniType<ServerToClientWSMessage>;

// Parser Message Types
/** 1 = information, 2 = warning, 3 = error. */
export type SeverityLevel = 1 | 2 | 3;

export type ParserMessage = {
  id: string;
  type: "warning" | "error" | "info";
  category:
    | "serial"
    | "hardware"
    | "structure"
    | "performance"
    | "library"
    | "pins"
    | "reserved-name";
  severity: SeverityLevel;
  /** Source file for project-aware parser diagnostics. */
  file?: string;
  line?: number;
  column?: number;
  message: string;
  suggestion?: string;
};

/** Where a finding of the I/O registry comes from: the static analysis, the running simulation, or both (plan 4.9). */
export type IOOrigin = "static" | "runtime" | "both";
export type IOFunction = "pinMode" | "digitalRead" | "digitalWrite" | "analogRead" | "analogWrite";

// I/O Pin Record for Registry Display
export interface IOPinRecord {
  /** Origin per function, set where static and runtime findings are merged. */
  origin?: Partial<Record<IOFunction, IOOrigin>>;
  pin: string;
  defined: boolean;
  // ── Numeric pin id (0-13 digital, 14-19 = A0-A5). Optional for compat. ──
  pinId?: number;
  // ── Per-operation line arrays (for extended / eye-on view) ───────────────
  pinModeLines?: Array<number | "runtime">;
  pinModeModes?: Array<PinMode>;
  digitalReadLines?: Array<number | "runtime">;
  digitalWriteLines?: Array<number | "runtime">;
  analogReadLines?: Array<number | "runtime">;
  analogWriteLines?: Array<number | "runtime">;
  /** Project-aware static locations, retained alongside legacy line arrays. */
  pinModeLocations?: SourceLocation[];
  digitalReadLocations?: SourceLocation[];
  digitalWriteLocations?: SourceLocation[];
  analogReadLocations?: SourceLocation[];
  analogWriteLocations?: SourceLocation[];
  // ── Conflict / warning flags (TC 9: write-on-input, TC 11: multi-mode) ───
  conflict?: boolean;
  conflictMessage?: string;
  // ── Legacy fields (kept for runtime path + backward compat) ─────────────
  /**
   * Legacy runtime field. Prefer pinModeLines and pinModeModes for static data.
   */
  pinMode?: number; // 0=INPUT, 1=OUTPUT, 2=INPUT_PULLUP
  /**
   * Legacy runtime field. Prefer pinModeLines for static data.
   */
  definedAt?: {
    line: number;
    loopContext?: {
      variable: string;
      operator: string;
      limit: number;
      startLine: number;
      endLine: number;
    };
  };
  /**
   * Legacy runtime and compatibility field for operation usage data.
   */
  usedAt?: Array<{
    line: number;
    operation: string;
    loopContext?: {
      variable: string;
      operator: string;
      limit: number;
      startLine: number;
      endLine: number;
    };
  }>;
}

// Output line for serial monitor/plotter and compilation output
export interface OutputLine {
  text: string;
  complete: boolean;
}
