import { useCallback, type Dispatch, type SetStateAction } from "react";

import type { ToastFn } from "@/hooks/use-toast";
import type { SimulationStatus } from "@shared/types/arduino.types";
import type { ServerCapabilities } from "@/lib/server-capabilities";

export function useSimulatorSerialPanel(params: {
  capabilities?: ServerCapabilities;
  /** Serial input to the current run's runtime. */
  sendSerial: (text: string, port: number) => void;
  simulationStatus: SimulationStatus;
  toast: ToastFn;
  setTxActivity: Dispatch<SetStateAction<number>>;
  setSerialInputValue: Dispatch<SetStateAction<string>>;
  clearSerialOutput: (port?: number) => void;
  /** The port the monitor shows: typing and Clear act on it (0 = `Serial`). */
  serialPort?: number;
  ensureBackendConnected: (actionLabel: string) => boolean;
}) {
  const {
    sendSerial,
    simulationStatus,
    toast,
    setTxActivity,
    setSerialInputValue,
    clearSerialOutput,
    ensureBackendConnected,
  } = params;
  const serialPort = params.serialPort ?? 0;

  const handleSerialSend = useCallback(
    (message: string, port = 0) => {
      if (params.capabilities && !params.capabilities.canUseRealtimeControls) return;
      if (!ensureBackendConnected("Send serial input")) return;

      if (simulationStatus !== "running") {
        toast({
          title:
            simulationStatus === "paused"
              ? "Simulation paused"
              : "Simulation not running",
          description:
            simulationStatus === "paused"
              ? "Resume the simulation to send serial input."
              : "Start the simulation to send serial input.",
          variant: "destructive",
        });
        return;
      }

      // Trigger TX LED blink when client sends data
      setTxActivity((prev) => prev + 1);

      sendSerial(message, port);
      setSerialInputValue("");
    },
    [ensureBackendConnected, simulationStatus, toast, setTxActivity, sendSerial, setSerialInputValue, params.capabilities],
  );

  const handleClearOutput = useCallback(() => {
    if (serialPort === 0) clearSerialOutput();
    else clearSerialOutput(serialPort);
  }, [clearSerialOutput, serialPort]);

  return {
    handleSerialSend,
    handleClearSerialOutput: handleClearOutput,
  };
}
