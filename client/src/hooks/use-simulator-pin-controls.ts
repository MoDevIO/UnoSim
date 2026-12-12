import { useCallback, type Dispatch, type SetStateAction } from "react";

import type { ToastFn } from "@/hooks/use-toast";
import type { SimulationStatus } from "@shared/types/arduino.types";
import type { PinState } from "@/hooks/use-simulation-store";
import type { ServerCapabilities } from "@/lib/server-capabilities";

export function useSimulatorPinControls(params: {
  capabilities?: ServerCapabilities;
  /** A digital input value for the current run's runtime. */
  setPin: (pin: number, value: number) => void;
  /** An analog slider value 0–1023 for the current run's runtime. */
  setAnalog: (pin: number, value: number) => void;
  simulationStatus: SimulationStatus;
  toast: ToastFn;
  setPinStates: Dispatch<SetStateAction<PinState[]>>;
}) {
  const { setPin, setAnalog, simulationStatus, toast, setPinStates } = params;

  const showSimulationNotActiveToast = useCallback(() => {
    toast({
      title: "Simulation not active",
      description: "Start the simulation to change pin values.",
      variant: "destructive",
    });
  }, [toast]);

  const handlePinToggle = useCallback(
    (pin: number, newValue: number) => {
      if (params.capabilities && !params.capabilities.canUseRealtimeControls) return;
      if (simulationStatus === "idle") {
        showSimulationNotActiveToast();
        return;
      }

      setPin(pin, newValue);

      // Update local pin state immediately for responsive UI
      setPinStates((prev) => {
        const newStates = [...prev];
        const existingIndex = newStates.findIndex((p) => p.pin === pin);
        if (existingIndex >= 0) {
          newStates[existingIndex] = {
            ...newStates[existingIndex],
            value: newValue,
          };
        }
        return newStates;
      });
    },
    [simulationStatus, setPin, setPinStates, showSimulationNotActiveToast, params.capabilities],
  );

  const handleAnalogChange = useCallback(
    (pin: number, newValue: number) => {
      if (params.capabilities && !params.capabilities.canUseRealtimeControls) return;
      if (simulationStatus === "idle") {
        showSimulationNotActiveToast();
        return;
      }

      setAnalog(pin, newValue);

      // Update local pin state immediately for responsive UI
      setPinStates((prev) => {
        const newStates = [...prev];
        const existingIndex = newStates.findIndex((p) => p.pin === pin);
        if (existingIndex >= 0) {
          newStates[existingIndex] = {
            ...newStates[existingIndex],
            value: newValue,
            type: "analog",
          };
        } else {
          newStates.push({ pin, mode: "INPUT", value: newValue, type: "analog" });
        }
        return newStates;
      });
    },
    [simulationStatus, setAnalog, setPinStates, showSimulationNotActiveToast, params.capabilities],
  );

  return {
    handlePinToggle,
    handleAnalogChange,
  };
}
