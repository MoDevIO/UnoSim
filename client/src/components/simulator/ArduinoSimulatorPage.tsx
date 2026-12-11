import { useArduinoSimulatorPage } from "@/components/simulator/useArduinoSimulatorPage";
import { ArduinoSimulatorPageLayout } from "@/components/simulator/ArduinoSimulatorPageLayout";

export default function ArduinoSimulatorPage() {
  const state = useArduinoSimulatorPage();
  return <ArduinoSimulatorPageLayout {...state} />;
}
