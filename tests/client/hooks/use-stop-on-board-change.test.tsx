import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { BoardId } from "@shared/boards";
import type { SimulationStatus } from "@shared/types/arduino.types";
import { useStopOnBoardChange } from "../../../client/src/hooks/use-stop-on-board-change";

function setup(boardId: BoardId | undefined, simulationStatus: SimulationStatus) {
  const stop = vi.fn();
  const discardBuild = vi.fn();
  const hook = renderHook(
    ({ board, status }: { board: BoardId | undefined; status: SimulationStatus }) => useStopOnBoardChange(board, status, stop, discardBuild),
    { initialProps: { board: boardId, status: simulationStatus } },
  );
  return { ...hook, stop, discardBuild };
}

describe("useStopOnBoardChange", () => {
  it("stops a held run and drops the build when the board changes", () => {
    const { rerender, stop, discardBuild } = setup("uno", "running");
    rerender({ board: "nano", status: "running" });
    expect(stop).toHaveBeenCalledOnce();
    expect(discardBuild).toHaveBeenCalledOnce();
  });

  it("only drops the build while no run is held", () => {
    const { rerender, stop, discardBuild } = setup("uno", "idle");
    rerender({ board: "mega2560", status: "idle" });
    expect(stop).not.toHaveBeenCalled();
    expect(discardBuild).toHaveBeenCalledOnce();
  });

  it("takes the first known board as no change, and ignores a status change on the same board", () => {
    const { rerender, stop, discardBuild } = setup(undefined, "idle");
    rerender({ board: "uno", status: "idle" });
    rerender({ board: "uno", status: "running" });
    expect(stop).not.toHaveBeenCalled();
    expect(discardBuild).not.toHaveBeenCalled();
  });
});
