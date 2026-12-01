import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import type { IOPinRecord } from "@shared/schema";
import type { SimulationStatus } from "@shared/types/arduino.types";
import type { SourceProject } from "@shared/source-project";
import {
  STATIC_REGISTRY_DEBOUNCE_MS,
  emptyIoRegistry,
  useIoRegistryState,
  useIoRegistryView,
} from "../../../client/src/hooks/use-io-registry";

const project = (code: string): SourceProject => ({ entryFile: "sketch.ino", files: { "sketch.ino": code } });
const runtimeRecord: IOPinRecord = { pin: "7", defined: true, usedAt: [{ line: 0, operation: "digitalWrite" }] } as IOPinRecord;

type Props = { sourceProject: SourceProject | null; compilationStatus: string; simulationStatus: SimulationStatus };

function renderRegistry(initial: Props) {
  return renderHook((props: Props) => {
    const registries = useIoRegistryState();
    const view = useIoRegistryView({ registries, boardId: "uno", ...props });
    return { registries, view };
  }, { initialProps: initial });
}

describe("emptyIoRegistry", () => {
  it("lists digital pins 0–13 and analog pins A0–A5, none in use", () => {
    const registry = emptyIoRegistry();
    expect(registry.map(({ pin }) => pin)).toEqual([...Array.from({ length: 14 }, (_, i) => String(i)), "A0", "A1", "A2", "A3", "A4", "A5"]);
    expect(registry.every(({ defined, usedAt }) => !defined && usedAt?.length === 0)).toBe(true);
  });
});

describe("useIoRegistry", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("starts from the empty registry and analyzes the source once edits pause", () => {
    const { result, rerender } = renderRegistry({ sourceProject: project("void setup(){}\nvoid loop(){}"), compilationStatus: "ready", simulationStatus: "idle" });
    expect(result.current.view).toEqual(emptyIoRegistry());

    rerender({ sourceProject: project("void setup(){ pinMode(7, OUTPUT); }\nvoid loop(){}"), compilationStatus: "ready", simulationStatus: "idle" });
    act(() => { vi.advanceTimersByTime(STATIC_REGISTRY_DEBOUNCE_MS - 1); });
    expect(result.current.view).toEqual(emptyIoRegistry());

    act(() => { vi.advanceTimersByTime(1); });
    expect(result.current.view.find(({ pin }) => pin === "7")?.defined).toBe(true);
  });

  it("shows nothing without a project to analyze", () => {
    const { result } = renderRegistry({ sourceProject: null, compilationStatus: "ready", simulationStatus: "idle" });
    act(() => { vi.advanceTimersByTime(STATIC_REGISTRY_DEBOUNCE_MS); });
    expect(result.current.view).toEqual([]);
  });

  it("merges the runtime snapshot only while the run is active, and drops it once the run is over", () => {
    const source = project("void setup(){}\nvoid loop(){}");
    const { result, rerender } = renderRegistry({ sourceProject: source, compilationStatus: "ready", simulationStatus: "running" });
    act(() => { vi.advanceTimersByTime(STATIC_REGISTRY_DEBOUNCE_MS); });
    act(() => result.current.registries.setRuntimeIoRegistry([runtimeRecord]));
    expect(result.current.view.find(({ pin }) => pin === "7")?.defined).toBe(true);

    rerender({ sourceProject: source, compilationStatus: "ready", simulationStatus: "idle" });
    expect(result.current.registries.runtimeIoRegistry).toBeNull();
    expect(result.current.view.some(({ pin, defined }) => pin === "7" && defined)).toBe(false);
  });

  it("resets the static registry to the empty one", () => {
    const { result } = renderRegistry({ sourceProject: null, compilationStatus: "ready", simulationStatus: "idle" });
    act(() => { vi.advanceTimersByTime(STATIC_REGISTRY_DEBOUNCE_MS); });
    expect(result.current.view).toEqual([]);
    act(() => result.current.registries.resetStaticIoRegistry());
    expect(result.current.view).toEqual(emptyIoRegistry());
  });
});
