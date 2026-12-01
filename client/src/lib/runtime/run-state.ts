import type { SimulationStatus } from "@shared/types/arduino.types";

/**
 * The displayed state of a tab's simulation run, for both runtimes (SSOT SimulationRuntime §3b).
 * The simulation controller owns it; everything else reports commands and events to it.
 *
 * - `running` and `paused` hold only once the runtime confirmed them; until then a start shows `queued`.
 * - Stop takes effect at once. The host mock's protocol has no run id, so the events of a stopped run
 *   are dropped until the server has answered every stop with `stopped`.
 */
export interface RunState {
  readonly status: SimulationStatus;
  /** What a `queued` start waits for; undefined outside `queued`. */
  readonly waitingFor?: QueuedReason;
  /** A pause or resume sent and not yet confirmed. */
  readonly pendingCommand?: PendingCommand;
  /** Host-mock stops the server has not answered with `stopped` yet; run events are dropped meanwhile. */
  readonly unansweredStops: number;
}

/** What a start waits for: the server connection, a simulation slot, or the runtime's confirmation. */
export type QueuedReason = "connection" | "slot" | "confirmation";
export type PendingCommand = "pause" | "resume";
export type ReportedStatus = "running" | "paused" | "queued" | "stopped";

export type RunAction =
  /** A start was handed to the runtime. */
  | { readonly type: "start" }
  /** An external start waits for the server connection before it can compile. */
  | { readonly type: "waitForConnection" }
  | { readonly type: "pause" }
  | { readonly type: "resume" }
  /** Stop: idle at once. `viaServer` when the stop went over the connection (host mock) and will be answered. */
  | { readonly type: "stop"; readonly viaServer: boolean }
  /** A `simulation_status`; the browser runtime's carry their run id and never belong to a stopped host-mock run. */
  | { readonly type: "reported"; readonly status: ReportedStatus; readonly fromBrowser?: boolean }
  /** The run ended without a status from the runtime: a compile or start failure, a new workspace. */
  | { readonly type: "ended" }
  /** The server connection is gone and with it the host-mock run and the answers to its stops. */
  | { readonly type: "connectionLost" }
  /** The pause or resume got no confirmation in time; the confirmed state stays. */
  | { readonly type: "commandUnanswered"; readonly command: PendingCommand }
  /** The server did not answer the stops in time: stop dropping events. */
  | { readonly type: "stopsUnanswered" };

export const INITIAL_RUN_STATE: RunState = { status: "idle", unansweredStops: 0 };

/** How a reported status is taken: applied, the answer to a stop, or a late report of a stopped run. */
export type ReportKind = "apply" | "stopAnswer" | "stale";

export function classifyReport(state: RunState, status: ReportedStatus, fromBrowser = false): ReportKind {
  if (fromBrowser || state.unansweredStops === 0) return "apply";
  return status === "stopped" ? "stopAnswer" : "stale";
}

/** True if a run event may reach the UI: always from the browser runtime, from the server once it answered every stop. */
export function acceptsRunEvent(state: RunState, fromBrowser = false): boolean {
  return fromBrowser || state.unansweredStops === 0;
}

function idle(state: RunState): RunState {
  return { status: "idle", unansweredStops: state.unansweredStops };
}

export function reduceRunState(state: RunState, action: RunAction): RunState {
  switch (action.type) {
    case "start":
      return { status: "queued", waitingFor: "confirmation", unansweredStops: state.unansweredStops };
    case "waitForConnection":
      return { status: "queued", waitingFor: "connection", unansweredStops: state.unansweredStops };
    case "pause":
      return state.status === "running" ? { ...state, pendingCommand: "pause" } : state;
    case "resume":
      return state.status === "paused" ? { ...state, pendingCommand: "resume" } : state;
    case "stop":
      return { status: "idle", unansweredStops: state.unansweredStops + (action.viaServer ? 1 : 0) };
    case "reported":
      return applyReport(state, action.status, action.fromBrowser ?? false);
    case "ended":
      return idle(state);
    case "connectionLost":
      return INITIAL_RUN_STATE;
    case "commandUnanswered":
      if (state.pendingCommand !== action.command) return state;
      return { status: state.status, unansweredStops: state.unansweredStops, ...(state.waitingFor ? { waitingFor: state.waitingFor } : {}) };
    case "stopsUnanswered":
      return state.unansweredStops === 0 ? state : { ...state, unansweredStops: 0 };
  }
}

function applyReport(state: RunState, status: ReportedStatus, fromBrowser: boolean): RunState {
  switch (classifyReport(state, status, fromBrowser)) {
    case "stale":
      return state;
    case "stopAnswer":
      return { ...state, unansweredStops: state.unansweredStops - 1 };
    case "apply":
      break;
  }
  switch (status) {
    case "stopped":
      return idle(state);
    case "queued":
      return { status: "queued", waitingFor: "slot", unansweredStops: state.unansweredStops };
    case "running":
    case "paused":
      return { status, unansweredStops: state.unansweredStops };
  }
}
