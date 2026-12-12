import { useArduinoSimulatorPage } from "@/components/simulator/use-arduino-simulator-page";
import { ArduinoSimulatorPageLayout } from "@/components/simulator/arduino-simulator-page-layout";

export default function ArduinoSimulatorPage() {
  const state = useArduinoSimulatorPage();
  return <ArduinoSimulatorPageLayout {...state} />;
}
