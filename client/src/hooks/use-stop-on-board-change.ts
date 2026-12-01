import { useEffect, useRef } from "react";
import type { BoardId } from "@shared/boards";
import { holdsServerSimulation, type SimulationStatus } from "@shared/types/arduino.types";

/**
 * A board change, from whichever place (Tools → Board, an example for another board), stops the run
 * and drops the build made for the old board (plan P4.5, P4.6). The first board is no change.
 */
export function useStopOnBoardChange(boardId: BoardId | undefined, simulationStatus: SimulationStatus, stop: () => void, discardBuild: () => void) {
  const previousBoard = useRef(boardId);
  useEffect(() => {
    const previous = previousBoard.current;
    previousBoard.current = boardId;
    if (previous === undefined || previous === boardId) return;
    if (holdsServerSimulation(simulationStatus)) stop();
    discardBuild();
  }, [boardId, simulationStatus, stop, discardBuild]);
}
