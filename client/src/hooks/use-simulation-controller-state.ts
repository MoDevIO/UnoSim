import { useState } from "react";
import type { DockerGccPhase } from "@/types/compilation.types";

export function useSimulationControllerState() {
  const [hasCompiledOnce, setHasCompiledOnce] = useState(false);
  const [simulationTimeout, setSimulationTimeout] = useState(60);
  const [dockerGccPhase, setDockerGccPhase] = useState<DockerGccPhase>("idle");
  return { hasCompiledOnce, setHasCompiledOnce,
    simulationTimeout, setSimulationTimeout, dockerGccPhase, setDockerGccPhase };
}
