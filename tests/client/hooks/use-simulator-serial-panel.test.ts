import { describe, it, expect, vi, type Mock } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { useSimulatorSerialPanel } from "@/hooks/use-simulator-serial-panel";
import { getServerCapabilities } from "@/lib/server-capabilities";

function createParams(overrides: Partial<Parameters<typeof useSimulatorSerialPanel>[0]> = {}) {
  return {
    sendSerial: vi.fn(),
    simulationStatus: "running" as const,
    toast: vi.fn(),
    setTxActivity: vi.fn(),
    setSerialInputValue: vi.fn(),
    clearSerialOutput: vi.fn(),
    ensureBackendConnected: vi.fn().mockReturnValue(true),
    ...overrides,
  };
}

describe("useSimulatorSerialPanel", () => {
  it("does not send serial input while the backend is offline", () => {
    const params = createParams({ capabilities: getServerCapabilities(false) });
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => result.current.handleSerialSend("hello"));

    expect(params.sendSerial).not.toHaveBeenCalled();
    expect(params.setTxActivity).not.toHaveBeenCalled();
    expect(params.setSerialInputValue).not.toHaveBeenCalled();
    expect(params.toast).not.toHaveBeenCalled();
  });

  it("sends serial message when running", () => {
    const params = createParams();
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => {
      result.current.handleSerialSend("test msg");
    });

    expect(params.sendSerial).toHaveBeenCalledWith("test msg", 0);
    expect(params.setSerialInputValue).toHaveBeenCalledWith("");
    expect(params.setTxActivity).toHaveBeenCalled();
  });

  it("blocks send when not connected", () => {
    const params = createParams({
      ensureBackendConnected: vi.fn().mockReturnValue(false),
    });
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => {
      result.current.handleSerialSend("test");
    });

    expect(params.sendSerial).not.toHaveBeenCalled();
  });

  it("shows toast when simulation is idle", () => {
    const params = createParams({ simulationStatus: "idle" as any });
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => {
      result.current.handleSerialSend("test");
    });

    expect(params.toast).toHaveBeenCalledWith(
      expect.objectContaining({ variant: "destructive" }),
    );
    expect(params.sendSerial).not.toHaveBeenCalled();
  });

  it("shows toast when simulation is paused", () => {
    const params = createParams({ simulationStatus: "paused" as any });
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => {
      result.current.handleSerialSend("test");
    });

    expect(params.toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Simulation paused" }),
    );
  });

  it("handleClearSerialOutput calls clearSerialOutput", () => {
    const params = createParams();
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => {
      result.current.handleClearSerialOutput();
    });

    expect(params.clearSerialOutput).toHaveBeenCalled();
  });
});

describe("useSimulatorSerialPanel with several serial ports (plan P5.3)", () => {
  it("sends to the given port, Serial when none is given", () => {
    const params = createParams();
    const { result } = renderHook(() => useSimulatorSerialPanel(params));

    act(() => result.current.handleSerialSend("to one", 1));
    act(() => result.current.handleSerialSend("to zero", 0));
    act(() => result.current.handleSerialSend("default"));

    // The overrides spread widens sendSerial to a union; the default is a mock.
    expect((params.sendSerial as Mock<(text: string, port: number) => void>).mock.calls).toEqual([["to one", 1], ["to zero", 0], ["default", 0]]);
  });

  it("clears the port the monitor shows", () => {
    const shown = createParams({ serialPort: 2 });
    const { result } = renderHook(() => useSimulatorSerialPanel(shown));
    act(() => result.current.handleClearSerialOutput());
    expect(shown.clearSerialOutput).toHaveBeenCalledWith(2);

    const serial = createParams();
    const { result: second } = renderHook(() => useSimulatorSerialPanel(serial));
    act(() => second.current.handleClearSerialOutput());
    expect(serial.clearSerialOutput).toHaveBeenCalledWith();
  });
});
