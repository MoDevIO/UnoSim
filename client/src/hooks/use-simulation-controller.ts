import { useCallback, useEffect, useMemo, useRef } from "react";
import { useEventCallback } from "./use-event-callback";
import { useMutation, type UseMutationResult } from "@tanstack/react-query";
import { Logger } from "@shared/logger";
import { normalizeSimulationTimeout } from "@shared/input-limits";
import { sketchSerialBaud } from "@shared/parser-patterns";
import type { SimulationStatus } from "@shared/types/arduino.types";
import type { IncomingArduinoMessage } from "@/types/websocket";
import { useSimulationControllerState } from "./use-simulation-controller-state";
import { useRunState } from "./use-run-state";
import { acceptsRunEvent, classifyReport, type PendingCommand, type ReportKind, type ReportedStatus } from "@/lib/runtime/run-state";
import { useSimulationLifecycle } from "./use-simulation-lifecycle";
import type { UseUiFeedbackAdapterResult } from "./use-ui-feedback-adapter";
import type { ServerCapabilities } from "@/lib/server-capabilities";
import type { BoardId, RuntimeKind } from "@shared/boards";
import type { SimulationArtifact } from "@shared/simulation-artifact";
import { getRuntimeHub, type RuntimeHub } from "@/lib/runtime/runtime-hub";
import { HostMockRuntime } from "@/lib/runtime/host-mock-runtime";
import { createRunCommands, type BrowserCommandLog, type RunCommands } from "@/lib/runtime/run-commands";

const logger = new Logger("useSimulationController");

/** How long the host mock may take to confirm a pause or resume, and to answer a stop (SSOT SimulationRuntime §3b). */
export const HOST_MOCK_ANSWER_MS = 5_000;

/**
 * The run as the rest of the page reports to it (SSOT SimulationRuntime §3b): the controller owns the displayed
 * state, the message handler, the compile path and the page only report what happened.
 */
export interface RunControl {
  /** A `simulation_status`; returns whether it was applied, answered a stop, or belonged to a stopped run. */
  report(status: ReportedStatus, fromBrowser: boolean): ReportKind;
  /** False for the server's events of a stopped run, until the server answered the stop. */
  acceptsEvent(fromBrowser: boolean): boolean;
  /** The run ended without a status from the runtime (compile or start failure). */
  end(): void;
  /** An external start waits for the server connection. */
  waitForConnection(): void;
  /** The server connection was lost: the host-mock run and the answers to its stops are gone. */
  connectionLost(): void;
  /** Stops the run at once; `send` tells the runtime (false when it holds no run). */
  stop(options: { send: boolean }): void;
}

export type SimulationControllerParams = {
  readonly capabilities?: ServerCapabilities;
  /** Synchronously relinquish pending REST compile-to-start ownership. */
  onStartOrStop?: () => void;
  /** The runtime of the next run (plan P3.1 selection); the host mock when not given. */
  runtimeKind?: RuntimeKind;
  /** Why the project's libraries may not run with this board and engine (SSOT Libraries §9); blocks every start. */
  startBlockReason?: () => string | undefined;
  /** The host mock can take over when the browser emulation has no image to run. */
  hostMockUsable?: boolean;
  /** The selected board: the worker refuses an image built for another one. */
  board?: BoardId;
  /** The runtimes of this tab; the shared hub when not given. */
  runtimeHub?: Pick<RuntimeHub, "load" | "peek" | "active" | "setActive">;
  /** Logs a serial or pin command the browser runtime took (the host mock's go out as messages and are logged there). */
  logBrowserCommand?: BrowserCommandLog;
  code: string;
  /** The content of every file of the project: an edit of any of them stops the run, opening another tab does not. */
  sourceSignature?: string;
  hasCompilationErrors: boolean;
  isModified?: boolean;
  ensureBackendConnected: (reason: string) => boolean;
  /** False when the message could not be sent (no open connection). */
  sendMessage: (message: IncomingArduinoMessage) => boolean;
  sendMessageImmediate?: (message: IncomingArduinoMessage) => boolean;
  resetPinUI: (opts?: { keepDetected?: boolean }) => void;
  clearOutputs: () => void;
  serialEventQueueRef: React.RefObject<
    Array<{ payload: IncomingArduinoMessage; receivedAt: number }>
  >;
  pendingPinConflicts: number[];
  startSimulationRef?: React.RefObject<(() => void) | null>;
  uiFeedback: Pick<
    UseUiFeedbackAdapterResult,
    | "logStopSimulation"
    | "logPauseSimulation"
    | "logResumeSimulation"
    | "logStartSimulation"
    | "logStartSimulationFallback"
    | "showSimulationStartedToast"
    | "showStartFailedToast"
    | "showCodeModifiedToast"
    | "showPauseFailedToast"
    | "showResumeFailedToast"
    | "showCommandNotConfirmedToast"
    | "showCommandNotSentToast"
    | "showPinConflictWarning"
    | "extractErrorMessage"
  >;
};

export type SimulationControllerResult = {
  simulationStatus: SimulationStatus;
  run: RunControl;
  /** Serial input and pin values for the current run, to whichever runtime runs it. */
  commands: Pick<RunCommands, "sendSerial" | "setPin" | "setAnalog">;
  hasCompiledOnce: boolean;
  setHasCompiledOnce: (value: boolean | ((previous: boolean) => boolean)) => void;
  simulationTimeout: number;
  setSimulationTimeout: (value: number | ((previous: number) => number)) => void;
  startMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  stopMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  pauseMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  resumeMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  handleStart: () => void;
  handleStop: () => void;
  handlePause: () => void;
  handleResume: () => void;
  stopSimulationImmediately: () => void;
  /** Cancels a browser start that is still loading the emulator (Stop does it itself). */
  cancelPendingStart: () => void;
  startSimulation: () => void;
  setCompiledCode: (code: string) => void;
  setCompiledHeaders?: (headers: Array<{ name: string; content: string }>) => void;
  setCompiledEntryFile?: (entryFile: string | undefined) => void;
  /** The flash image of the latest build, from the compile result (anything that is not an artifact clears it). */
  setCompiledArtifact: (artifact: unknown) => void;
  /** True if the next start runs in the browser (selected, and the latest build has an image). */
  willStartInBrowser: () => boolean;
  /** True while a browser run is active and can be reset without compiling again. */
  canResetWithoutCompile: () => boolean;
  /** CPU reset of the running browser emulation; false if there is none. */
  resetWithoutCompile: () => boolean;
  startSimulationRef: React.RefObject<(() => void) | null>;
  suppressAutoStopOnce: () => void;
};

/** Cheap shape check of a compile result's `artifact`; the schema validates it when the run starts. */
function looksLikeArtifact(value: unknown): value is SimulationArtifact {
  if (typeof value !== "object" || value === null) return false;
  const { flashBase64, sha256, buildId } = value as Record<string, unknown>;
  return typeof flashBase64 === "string" && typeof sha256 === "string" && typeof buildId === "string";
}

export function useSimulationController(
  params: SimulationControllerParams,
): SimulationControllerResult {
  const runState = useRunState();
  const { dispatch: dispatchRun, current: currentRun } = runState;
  const simulationStatus = runState.state.status;
  const {
    hasCompiledOnce,
    setHasCompiledOnce,
    simulationTimeout,
    setSimulationTimeout,
  } = useSimulationControllerState();
  const compiledCodeRef = useRef<string | null>(null);
  const compiledHeadersRef = useRef<Array<{ name: string; content: string }>>([]);
  const compiledEntryFileRef = useRef<string | undefined>(undefined);
  const compiledArtifactRef = useRef<unknown>(undefined);
  /**
   * Identifies the start in flight. A browser start waits for the emulator code to load; Stop, a new
   * workspace or a discarded build in that time cancel it by taking the next number.
   */
  const startToken = useRef(0);
  const cancelPendingStart = useCallback(() => {
    startToken.current++;
  }, []);
  const hub = params.runtimeHub ?? getRuntimeHub();
  const internalStartRef = useRef<(() => void) | null>(null);
  const startSimulationRef = params.startSimulationRef ?? internalStartRef;
  const canSimulate = params.capabilities?.canSimulate ?? true;

  /** Browser runs do not need the server: stop, pause and resume work without the connection. */
  const browserRunActive = useCallback(() => hub.active === "browser", [hub]);
  const { runtimeKind, hostMockUsable, ensureBackendConnected, onStartOrStop, startBlockReason, uiFeedback } = params;
  /**
   * True if the next start runs in the browser: selected, and the latest build has an image. Reads the
   * current selection: a compile-and-start clicked before the server config arrived asks when its compile ends.
   */
  const startsInBrowser = useEventCallback(
    () => runtimeKind === "browser" && (looksLikeArtifact(compiledArtifactRef.current) || hostMockUsable === false),
  );

  // The host mock sends its commands through the page's guarded senders; a start that cannot go out
  // unbuffered falls back to the buffered queue and says so in the debug log.
  const sendBuffered = useEventCallback((message: IncomingArduinoMessage) => {
    const sent = params.sendMessage(message);
    if (!sent) params.uiFeedback.showCommandNotSentToast(message.type);
    return sent;
  });
  const sendUnbuffered = useEventCallback((message: IncomingArduinoMessage) => {
    if (!params.sendMessageImmediate) return false;
    const sent = params.sendMessageImmediate(message);
    if (!sent && message.type === "start_simulation") params.uiFeedback.logStartSimulationFallback();
    return sent;
  });
  const hostMock = useMemo(() => new HostMockRuntime({ send: sendBuffered, sendImmediate: sendUnbuffered }), [sendBuffered, sendUnbuffered]);
  const logBrowserCommand = useEventCallback((command: string, detail: Record<string, unknown>) => params.logBrowserCommand?.(command, detail));
  const commands = useMemo(() => createRunCommands({ hub, hostMock, logBrowserCommand }), [hub, hostMock, logBrowserCommand]);

  /** Idle at once; a stop sent over the connection (host mock) is answered by the server, whose late run events are dropped until then. */
  const stopRun = useCallback(({ send }: { send: boolean }) => {
    cancelPendingStart();
    if (send) commands.stop();
    dispatchRun({ type: "stop", viaServer: send && hub.active !== "browser" });
  }, [cancelPendingStart, commands, dispatchRun, hub]);

  const stopSimulationImmediately = useCallback(() => {
    if (!canSimulate) return;
    params.uiFeedback.logStopSimulation(hub.active);
    stopRun({ send: true });
    params.serialEventQueueRef.current = [];
    params.resetPinUI({ keepDetected: true });
  }, [canSimulate, params, hub, stopRun]);

  const stopMutation = useMutation({
    // These mutations send WebSocket messages or call the browser runtime, never HTTP: a browser run must
    // stay controllable when the browser reports being offline (networkMode "online" would pause them).
    networkMode: "always",
    mutationFn: async () => {
      stopSimulationImmediately();
      return { success: true };
    },
  });

  const pauseMutation = useMutation({
    // These mutations send WebSocket messages or call the browser runtime, never HTTP: a browser run must
    // stay controllable when the browser reports being offline (networkMode "online" would pause them).
    networkMode: "always",
    // The display changes with the runtime's confirmation only (SSOT SimulationRuntime §3b).
    mutationFn: async () => {
      params.uiFeedback.logPauseSimulation(hub.active);
      dispatchRun({ type: "pause" });
      commands.pause();
      return { success: true };
    },
    onError: () => params.uiFeedback.showPauseFailedToast(),
  });

  const resumeMutation = useMutation({
    // These mutations send WebSocket messages or call the browser runtime, never HTTP: a browser run must
    // stay controllable when the browser reports being offline (networkMode "online" would pause them).
    networkMode: "always",
    mutationFn: async () => {
      params.uiFeedback.logResumeSimulation(hub.active);
      dispatchRun({ type: "resume" });
      commands.resume();
      return { success: true };
    },
    onError: () => params.uiFeedback.showResumeFailedToast(),
  });

  /** Loads the emulator on demand and starts the run, unless Stop, a new start or a discarded build ended this start meanwhile. */
  const startBrowserRun = async (token: number, compiledArtifact: unknown, timeout: number) => {
    // The schema and the runtime load on demand: they stay out of the initial bundle.
    const { parseSimulationArtifact } = await import("@shared/simulation-artifact");
    const artifact = parseSimulationArtifact(compiledArtifact);
    if (!artifact) throw new Error("The latest build has no image for the browser emulation. Compile again.");
    const runtime = await hub.load();
    if (token !== startToken.current) return { success: true, browser: true, cancelled: true };
    // Start first: replacing a run reports the old one stopped, which must not end the new one.
    const serialBaud = sketchSerialBaud(compiledCodeRef.current ?? "");
    runtime.start({
      kind: "browser", artifact, ...(params.board ? { board: params.board } : {}), timeoutSec: timeout,
      ...(serialBaud === undefined ? {} : { serialBaud }),
    });
    hub.setActive("browser");
    // Pending until the worker confirms the run, which takes a message round trip: the runtime then
    // reports `running` (or `stopped`). Set after start, which reports a replaced run stopped at once.
    dispatchRun({ type: "start" });
    return { success: true, browser: true, cancelled: false };
  };

  const startMutation = useMutation({
    // These mutations send WebSocket messages or call the browser runtime, never HTTP: a browser run must
    // stay controllable when the browser reports being offline (networkMode "online" would pause them).
    networkMode: "always",
    mutationFn: async () => {
      const token = ++startToken.current;
      // The build this start is made for: a later build or a discarded one does not change what it runs.
      const compiledArtifact = compiledArtifactRef.current;
      const timeout = normalizeSimulationTimeout(simulationTimeout);
      logger.debug(`[CLIENT] startMutation invoked, simulationTimeout=${timeout}`);
      params.resetPinUI({ keepDetected: true });
      params.uiFeedback.logStartSimulation(timeout, !!compiledCodeRef.current, startsInBrowser() ? "browser" : "host-mock", compiledArtifact);
      if (startsInBrowser()) return startBrowserRun(token, compiledArtifact, timeout);
      hub.setActive("host-mock");
      // Queued until the server reports the run running (SSOT SimulationRuntime §3b).
      dispatchRun({ type: "start" });
      hostMock.start({
        kind: "host-mock",
        code: compiledCodeRef.current ?? "",
        headers: compiledHeadersRef.current,
        ...(compiledEntryFileRef.current ? { entryFile: compiledEntryFileRef.current } : {}),
        timeoutSec: timeout,
      });
      return { success: true, browser: false, cancelled: false };
    },
    onSuccess: ({ cancelled }) => {
      if (cancelled) return;
      if (params.pendingPinConflicts.length > 0) {
        params.uiFeedback.showPinConflictWarning(params.pendingPinConflicts);
      }
    },
    onError: (error: unknown) => {
      params.uiFeedback.showStartFailedToast(params.uiFeedback.extractErrorMessage(error));
      if (params.isModified && hasCompiledOnce) params.uiFeedback.showCodeModifiedToast();
    },
  });

  const startSimulation = useCallback(() => {
    onStartOrStop?.();
    if (canSimulate) startMutation.mutate();
  }, [canSimulate, startMutation, onStartOrStop]);
  const setCompiledCode = useCallback((code: string) => {
    compiledCodeRef.current = code;
  }, []);
  const setCompiledHeaders = useCallback((headers: Array<{ name: string; content: string }>) => {
    compiledHeadersRef.current = headers;
  }, []);
  const setCompiledEntryFile = useCallback((entryFile: string | undefined) => {
    compiledEntryFileRef.current = entryFile;
  }, []);
  const handleStart = useCallback(() => {
    onStartOrStop?.();
    if (!canSimulate) return;
    const blocked = startBlockReason?.();
    if (blocked) {
      uiFeedback.showStartFailedToast(blocked);
      return;
    }
    if (!startsInBrowser() && !ensureBackendConnected("Start simulation")) return;
    startSimulation();
  }, [canSimulate, ensureBackendConnected, startSimulation, onStartOrStop, startBlockReason, uiFeedback, startsInBrowser]);
  const handleStop = useCallback(() => {
    onStartOrStop?.();
    if (!canSimulate) return;
    if (!browserRunActive() && !ensureBackendConnected("Stop simulation")) return;
    stopMutation.mutate();
  }, [canSimulate, ensureBackendConnected, stopMutation, onStartOrStop, browserRunActive]);
  const handlePause = useCallback(() => {
    if (!canSimulate) return;
    if (!browserRunActive() && !ensureBackendConnected("Pause simulation")) return;
    pauseMutation.mutate();
  }, [canSimulate, ensureBackendConnected, pauseMutation, browserRunActive]);
  const handleResume = useCallback(() => {
    if (!canSimulate) return;
    if (!browserRunActive() && !ensureBackendConnected("Resume simulation")) return;
    resumeMutation.mutate();
  }, [canSimulate, ensureBackendConnected, resumeMutation, browserRunActive]);

  const setCompiledArtifact = useCallback((artifact: unknown) => {
    compiledArtifactRef.current = looksLikeArtifact(artifact) ? artifact : undefined;
  }, []);
  /** A runtime whose features include a reset without compiling (the browser emulation) restarts the running or paused sketch. */
  const canResetWithoutCompile = useCallback(
    () => commands.active()?.features.resetWithoutCompile === true && (simulationStatus === "running" || simulationStatus === "paused"),
    [simulationStatus, commands],
  );
  const resetWithoutCompile = useCallback(() => {
    if (!canResetWithoutCompile()) return false;
    params.serialEventQueueRef.current = [];
    params.clearOutputs();
    params.resetPinUI({ keepDetected: true });
    commands.active()?.reset();
    return true;
  }, [canResetWithoutCompile, commands, params]);

  startSimulationRef.current = startSimulation;

  // The host mock gets 5 s to confirm a pause or resume; then a notice, and the confirmed state stays.
  // The browser runtime supervises its own deadlines and ends the run (SSOT SimulationRuntime §3a).
  const { pendingCommand, unansweredStops, waitingFor } = runState.state;
  const notifyUnconfirmed = useEventCallback((command: PendingCommand) => uiFeedback.showCommandNotConfirmedToast(command));
  useEffect(() => {
    if (!pendingCommand || hub.active === "browser") return;
    const timer = setTimeout(() => {
      dispatchRun({ type: "commandUnanswered", command: pendingCommand });
      notifyUnconfirmed(pendingCommand);
    }, HOST_MOCK_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [pendingCommand, hub, dispatchRun, notifyUnconfirmed]);
  // A stop the server never answers must not silence the next run.
  useEffect(() => {
    if (unansweredStops === 0) return;
    const timer = setTimeout(() => dispatchRun({ type: "stopsUnanswered" }), HOST_MOCK_ANSWER_MS);
    return () => clearTimeout(timer);
  }, [unansweredStops, dispatchRun]);

  const stopAndTell = useCallback(() => stopRun({ send: true }), [stopRun]);
  const run = useMemo<RunControl>(() => ({
    report: (status, fromBrowser) => {
      const kind = classifyReport(currentRun(), status, fromBrowser);
      dispatchRun({ type: "reported", status, fromBrowser });
      return kind;
    },
    acceptsEvent: (fromBrowser) => acceptsRunEvent(currentRun(), fromBrowser),
    end: () => dispatchRun({ type: "ended" }),
    waitForConnection: () => dispatchRun({ type: "waitForConnection" }),
    connectionLost: () => dispatchRun({ type: "connectionLost" }),
    stop: stopRun,
  }), [currentRun, dispatchRun, stopRun]);

  const lifecycle = useSimulationLifecycle({
    code: params.code,
    ...(params.sourceSignature === undefined ? {} : { sourceSignature: params.sourceSignature }),
    isStarting: simulationStatus === "queued" && waitingFor !== "connection",
    simulationStatus,
    stopRun: stopAndTell,
    resetPinUI: params.resetPinUI,
    clearOutputs: params.clearOutputs,
    handlePause,
    handleResume,
    hasCompilationErrors: params.hasCompilationErrors,
  });

  return {
    simulationStatus,
    run,
    commands,
    hasCompiledOnce,
    setHasCompiledOnce,
    simulationTimeout,
    setSimulationTimeout,
    startMutation,
    stopMutation,
    pauseMutation,
    resumeMutation,
    handleStart,
    handleStop,
    handlePause,
    handleResume,
    stopSimulationImmediately,
    cancelPendingStart,
    startSimulation,
    setCompiledCode,
    setCompiledHeaders,
    setCompiledEntryFile,
    setCompiledArtifact,
    willStartInBrowser: startsInBrowser,
    canResetWithoutCompile,
    resetWithoutCompile,
    startSimulationRef,
    suppressAutoStopOnce: lifecycle.suppressAutoStopOnce,
  };
}
