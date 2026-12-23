import type { RuntimeKind } from "@shared/boards";
import React, { useState, useEffect } from "react";
import clsx from "clsx";
import { CircleCheck, CircleX } from "lucide-react";
import { ToolbarStatusIcon } from "@/components/ui/toolbar-status-icon";
import { StatusDot } from "@/components/ui/status-dot";
import { getStatusTextClass, type ApplicationStatus } from "@/lib/status-semantics";
import type { SimulationStatus, ClientState } from "@shared/types/arduino.types";
import type { CompilationStatus } from "@/types/compilation.types";
import type { ConnectionState } from "@/lib/websocket-manager";

// ── Constants ─────────────────────────────────────────────────────────────────

/** Minimum ms any state label stays visible before switching to a new one. */
const STATE_MIN_MS = 600;

// ── Pure helpers ──────────────────────────────────────────────────────────────

function deriveClientState(
  simulationStatus: SimulationStatus,
  compilationStatus: CompilationStatus,
  pendingExternalStart: boolean = false,
): ClientState {
  // pendingExternalStart means START_SIMULATION was received before the WS
  // connected (or before the backend was reachable).  The instance is waiting
  // for the compile + WS handshake phase — NOT for a simulation runner slot.
  // Without this check, simulationStatus === "queued" (set client-side by
  // handleExternalStartSimulation) would make the badge show QUEUED_FOR_SIMULATION
  // while the instance is actually queued for compilation.
  if (pendingExternalStart) return "QUEUED_FOR_COMPILING";
  if (compilationStatus === "compiling") return "COMPILING";
  if (simulationStatus === "queued") return "QUEUED_FOR_SIMULATION";
  if (simulationStatus === "running") return "RUNNING";
  if (simulationStatus === "paused") return "PAUSED";
  if (compilationStatus === "error") return "ERROR";
  return "IDLE";
}

function clientStateTone(state: ClientState): ApplicationStatus {
  switch (state) {
    case "RUNNING": return "success";
    case "PAUSED": return "warning";
    case "RUNNING_STARTING":
    case "COMPILING":
    case "QUEUED_FOR_COMPILING":
    case "QUEUED_FOR_SIMULATION": return "busy";
    case "ERROR": return "error";
    default: return "idle";
  }
}

function clientStateColor(state: ClientState): string {
  return getStatusTextClass(clientStateTone(state));
}

function compilationStatusTone(status: CompilationStatus): ApplicationStatus {
  if (status === "compiling") return "busy";
  if (status === "error") return "error";
  return "success";
}

function compilationStatusLabel(status: CompilationStatus): string {
  switch (status) {
    case "ready": return "HTTP ready";
    case "compiling": return "HTTP compiling";
    case "success": return "HTTP success";
    case "error": return "HTTP error";
  }
}

/** WS status is based on connection state only, not simulation telemetry. */
function wsStatusTone(wsState: ConnectionState, hasEverConnected: boolean): ApplicationStatus {
  if (wsState === "connected") return "success";
  if (wsState === "connecting" || wsState === "reconnecting") return "busy";
  return hasEverConnected ? "error" : "idle";
}

function wsStatusLabel(wsState: ConnectionState, hasEverConnected: boolean): string {
  if (wsState === "connected") return "WebSocket connected";
  if (wsState === "connecting") return "WebSocket connecting";
  if (wsState === "reconnecting") return "WebSocket reconnecting";
  return hasEverConnected ? "WebSocket disconnected" : "WebSocket not connected";
}

/** True when WS previously connected but is now disconnected/lost. */
function isWsError(wsState: ConnectionState, hasEverConnected: boolean): boolean {
  if (wsState === "connected" || wsState === "connecting" || wsState === "reconnecting") return false;
  return hasEverConnected;
}

function slotLabel(workerIndex: number | undefined, workerTotal: number | undefined): string | null {
  if (workerIndex === undefined || workerTotal === undefined) return null;
  return `#${workerIndex + 1}/${workerTotal}`;
}

function isSimulationActive(status: SimulationStatus): boolean {
  return status === "running" || status === "paused" || status === "queued";
}

function usesBrowserEngine({ browserRun, engine }: Pick<SimCockpitProps, "browserRun" | "engine">): boolean {
  return browserRun?.active === true || engine === "browser";
}

/** Shows `value` at once when `showAtOnce` is set; otherwise the previous one stays readable for STATE_MIN_MS. */
function useReadableState<T>(value: T, showAtOnce: boolean): T {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (showAtOnce) {
      setShown(value);
      return undefined;
    }
    const timer = setTimeout(() => setShown(value), STATE_MIN_MS);
    return () => clearTimeout(timer);
  }, [value, showAtOnce]);
  return shown;
}

// ── Sub-components ────────────────────────────────────────────────────────────

interface StatCellProps {
  readonly label: string;
  readonly value: React.ReactNode;
  readonly valueClass?: string;
}

/** A compact 2-row stat cell: dim label on top, bright value below. */
function StatCell({ label, value, valueClass }: StatCellProps) {
  return (
    <div className="flex flex-col items-start leading-tight">
      <span
        className="uppercase tracking-wider text-muted-foreground whitespace-nowrap"
        style={{ fontSize: "calc(9px * var(--ui-font-scale))" }}
      >
        {label}
      </span>
      <span
        className={clsx("font-bold font-mono whitespace-nowrap", valueClass ?? "text-cockpit-ink/50")}
        style={{ fontSize: "calc(11px * var(--ui-font-scale))" }}
      >
        {value}
      </span>
    </div>
  );
}

function ColSep() {
  return <div className="w-px h-5 bg-cockpit-ink/10 self-center mx-0.5 shrink-0" />;
}

function InfoSep() {
  return <span className="text-cockpit-ink/30">|</span>;
}

/** HTTP dot, and the compile slot while a compilation is in progress. */
function CompilationInfo({ status, slot }: { readonly status: CompilationStatus; readonly slot: string | null }) {
  return (
    <span className="flex items-center gap-1">
      <span className="text-cockpit-ink/50">HTTP:</span>
      <StatusDot
        status={compilationStatusTone(status)}
        label={compilationStatusLabel(status)}
        pulse={status === "compiling"}
      />
      {slot && (
        <>
          <InfoSep />
          <span className="text-cockpit-ink/50">SLOT:</span>
          <span className="text-cockpit-ink/50">{slot}</span>
        </>
      )}
    </span>
  );
}

/** A run of the browser engine: the engine and, once known, the real-time factor. */
function BrowserRunInfo({ realTimeFactor }: { readonly realTimeFactor: number | undefined }) {
  return (
    <span className="flex items-center gap-1" data-testid="browser-run-info">
      <span className="text-cockpit-ink/50">ENGINE:</span>
      <span className="text-accent-cyan font-bold font-mono whitespace-nowrap">BROWSER</span>
      {realTimeFactor !== undefined && (
        <>
          <InfoSep />
          <span className="text-accent-cyan font-bold font-mono whitespace-nowrap" data-testid="real-time-factor">
            {`×${realTimeFactor.toFixed(2)}`}
          </span>
        </>
      )}
    </span>
  );
}

/** The server-side simulation (Legacy): the WS dot, and the runner slot while a simulation is active. */
function ServerRunInfo({ isLegacy, wsState, hasEverConnected, slot }: {
  readonly isLegacy: boolean;
  readonly wsState: ConnectionState;
  readonly hasEverConnected: boolean;
  readonly slot: string | null;
}) {
  return (
    <span className="flex items-center gap-1">
      {isLegacy && (
        <>
          <span className="text-cockpit-ink/50">ENGINE:</span>
          <span className="text-status-warning font-bold font-mono whitespace-nowrap" data-testid="legacy-engine-info">LEGACY</span>
          <InfoSep />
        </>
      )}
      <span className="text-cockpit-ink/50">WS:</span>
      <StatusDot
        status={wsStatusTone(wsState, hasEverConnected)}
        label={wsStatusLabel(wsState, hasEverConnected)}
        pulse={wsState === "connecting" || wsState === "reconnecting"}
      />
      {slot && (
        <>
          <InfoSep />
          <span className="text-accent-cyan font-bold font-mono whitespace-nowrap">{slot}</span>
        </>
      )}
    </span>
  );
}

/** Normal mode: icon-only server status. */
function ServerStatusIcon({ reachable }: { readonly reachable: boolean }) {
  return (
    <ToolbarStatusIcon
      className="hidden lg:flex"
      icon={reachable
        ? <CircleCheck aria-hidden="true" />
        : <CircleX aria-hidden="true" />}
      label={reachable ? "Server connected" : "Server offline"}
      status={reachable ? "success" : "error"}
    />
  );
}

// ── Component interface ───────────────────────────────────────────────────────

interface SimCockpitProps {
  simulationStatus?: SimulationStatus;
  compilationStatus?: CompilationStatus;
  workerIndex?: number;
  workerTotal?: number;
  /** A browser emulation run: the header shows the engine and the real-time factor instead of a runner slot. */
  browserRun?: { readonly active: boolean; readonly realTimeFactor?: number };
  /** The runtime of the current run, or of the next one while idle; the debug bar names it (plan P3.6). */
  engine?: RuntimeKind;
  backendReachable?: boolean;
  isConnected?: boolean;
  wsConnectionState?: ConnectionState;
  wsHasEverConnected?: boolean;
  baudRate?: number;
  debugMode?: boolean;
  /** When true, a START_SIMULATION arrived before the WS connected; the instance
   *  is waiting for compilation, not for a simulation runner slot. Without this
   *  flag deriveClientState incorrectly shows QUEUED_FOR_SIMULATION instead of
   *  QUEUED_FOR_COMPILING because simulationStatus is set to "queued" client-side
   *  by handleExternalStartSimulation. */
  pendingExternalStart?: boolean;
  /** @deprecated kept for prop compatibility; no longer used for WS dot logic */
  serverStatus?: unknown;
}

export const SimCockpit: React.FC<SimCockpitProps> = React.memo(({
  simulationStatus = "idle",
  compilationStatus = "ready",
  backendReachable = true,
  wsConnectionState = "disconnected",
  wsHasEverConnected = false,
  workerIndex,
  workerTotal,
  browserRun,
  engine,
  debugMode = false,
  pendingExternalStart = false,
}) => {

  // The blue dot stays visible for at least STATE_MIN_MS, even on fast compiles.
  const visualCompStatus = useReadableState(compilationStatus, compilationStatus === "compiling");
  // Active states show immediately; only the downgrade back to IDLE is delayed.
  const clientState = deriveClientState(simulationStatus, compilationStatus, pendingExternalStart);
  const visualClientState = useReadableState(clientState, clientState !== "IDLE");

  if (!debugMode) return <ServerStatusIcon reachable={backendReachable} />;

  // ── Debug mode: 3-group status row ───────────────────────────────────
  const slot = isWsError(wsConnectionState, wsHasEverConnected) ? null : slotLabel(workerIndex, workerTotal);
  return (
    <div
      className="hidden lg:flex items-center gap-2 text-[10px] font-medium"
      data-testid="sim-cockpit-debug"
    >
      {/* GROUP 1: CLIENT state */}
      <StatCell
        label="CLIENT"
        value={<span data-testid="client-state-badge">{visualClientState}</span>}
        valueClass={clientStateColor(visualClientState)}
      />

      <ColSep />

      {/* GROUP 2: COMPILATION */}
      <StatCell
        label="COMPILATION"
        value={<CompilationInfo status={visualCompStatus} slot={visualCompStatus === "compiling" ? slot : null} />}
      />

      <ColSep />

      {/* GROUP 3: SIMULATION — the engine of the run decides what is worth showing */}
      <StatCell
        label="SIMULATION"
        value={usesBrowserEngine({ browserRun, engine })
          ? <BrowserRunInfo realTimeFactor={browserRun?.realTimeFactor} />
          : (
            <ServerRunInfo
              isLegacy={engine === "host-mock"}
              wsState={wsConnectionState}
              hasEverConnected={wsHasEverConnected}
              slot={isSimulationActive(simulationStatus) ? slot : null}
            />
          )}
      />
    </div>
  );
});

SimCockpit.displayName = "SimCockpit";
