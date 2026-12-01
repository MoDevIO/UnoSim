import { useCallback, useEffect, useRef, useState } from "react";
import type { BoardId, RuntimeKind } from "@shared/boards";
import type { OutputTab } from "@/types/compilation.types";
import type { ServerStatusEventData } from "@/types/external-api";
import { isAnalogPin } from "@/lib/active-board";
import type { SimulationStatus } from "@shared/types/arduino.types";
import {
  emitServerStatusEvent,
  emitSimulationStateEvent,
  useExternalApi,
} from "./use-external-api";

type InternalServerStatus = Pick<ServerStatusEventData, "sandboxRunners" | "compileSlots">;

interface UseSimulatorExternalControlParams {
  allowedOrigin: string;
  backendReachable: boolean;
  isConnected: boolean;
  compileAndStartAction: () => void;
  handleStop: () => void;
  handlePause: () => void;
  handleResume: () => void;
  setCode: (code: string) => void;
  /** Marks a start that waits for the server connection (SSOT SimulationRuntime §3b). */
  waitForConnection: () => void;
  /** Pin values for the current run's runtime. */
  pinCommands: { setPin: (pin: number, value: number) => void; setAnalog: (pin: number, value: number) => void };
  pinStates: Array<{ pin: number; value?: number }>;
  handleSerialSend: (data: string, port?: number) => void;
  setSimulationTimeout: (timeout: number) => void;
  setActiveOutputTab: (tab: OutputTab) => void;
  simulationStatus: SimulationStatus;
  compilationStatus: string;
  serverStatus: InternalServerStatus | null;
  /** The selected board and runtime, for GET_STATE and the pin checks of API 1.5.0. */
  getBoardInfo?: () => { board: BoardId; boardName: string; runtime?: RuntimeKind; serialPorts?: number };
}

/** Atomically claims a queued external start once its prerequisites are ready. */
export function claimPendingExternalStart(
  pendingRef: { current: boolean },
  prerequisitesReady: boolean,
): boolean {
  if (!prerequisitesReady || !pendingRef.current) return false;
  pendingRef.current = false;
  return true;
}

export function useSimulatorExternalControl(
  params: UseSimulatorExternalControlParams,
): { pendingExternalStart: boolean } {
  // React state drives the externally visible status, while the ref is the
  // synchronous one-shot claim used to prevent duplicate compiles when this
  // effect is re-run during rapid readiness/status updates.
  const pendingExternalStartRef = useRef(false);
  const [pendingExternalStart, setPendingExternalStart] = useState(false);

  const { compileAndStartAction } = params;
  useEffect(() => {
    if (
      claimPendingExternalStart(
        pendingExternalStartRef,
        params.isConnected && params.backendReachable,
      )
    ) {
      setPendingExternalStart(false);
      compileAndStartAction();
    }
  }, [
    params.isConnected,
    params.backendReachable,
    compileAndStartAction,
  ]);

  const handleExternalStartSimulation = useCallback(() => {
    if (params.isConnected && params.backendReachable) {
      params.compileAndStartAction();
    } else {
      pendingExternalStartRef.current = true;
      setPendingExternalStart(true);
      params.waitForConnection();
      emitSimulationStateEvent("QUEUED_FOR_COMPILING");
    }
  }, [params]);

  const handleExternalStopSimulation = useCallback(() => {
    pendingExternalStartRef.current = false;
    setPendingExternalStart(false);
    params.handleStop();
  }, [params]);

  const deriveClientState = useCallback((): string => {
    if (pendingExternalStart) return "QUEUED_FOR_COMPILING";
    if (params.compilationStatus === "compiling") return "COMPILING";
    if (params.simulationStatus === "queued") return "QUEUED_FOR_SIMULATION";
    if (params.simulationStatus === "running") return "RUNNING";
    if (params.simulationStatus === "paused") return "PAUSED";
    return "IDLE";
  }, [pendingExternalStart, params.compilationStatus, params.simulationStatus]);

  useExternalApi({
    allowedOrigin: params.allowedOrigin,
    onLoadCode: params.setCode,
    onStartSimulation: handleExternalStartSimulation,
    onStopSimulation: handleExternalStopSimulation,
    onPauseSimulation: params.handlePause,
    onResumeSimulation: params.handleResume,
    onSetPinState: (pin, value) => {
      // A value above 1 on an analog input of the selected board (A0–A5 Uno, A0–A7 Nano, A0–A15 Mega) is an analog value.
      if (isAnalogPin(pin) && value > 1) params.pinCommands.setAnalog(pin, value);
      else params.pinCommands.setPin(pin, value);
    },
    getPinState: (pin) => {
      const found = params.pinStates.find((pinState) => pinState.pin === pin);
      return found?.value ?? 0;
    },
    onSerialInput: params.handleSerialSend,
    onSetSimulationTimeout: params.setSimulationTimeout,
    onSetOutputTab: params.setActiveOutputTab,
    getSimulationState: deriveClientState,
    ...(params.getBoardInfo ? { getBoardInfo: params.getBoardInfo } : {}),
    getServerStatus: () => params.serverStatus && {
      serverReachable: params.backendReachable,
      sandboxRunners: params.serverStatus.sandboxRunners,
      compileSlots: params.serverStatus.compileSlots,
    },
  });

  useEffect(() => {
    if (!params.serverStatus) return;
    emitServerStatusEvent({
      serverReachable: params.backendReachable,
      sandboxRunners: params.serverStatus.sandboxRunners,
      compileSlots: params.serverStatus.compileSlots,
    });
  }, [params.serverStatus, params.backendReachable]);

  return { pendingExternalStart };
}
