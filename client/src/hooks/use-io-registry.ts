import { useCallback, useEffect, useMemo, useState } from "react";
import type { BoardId } from "@shared/boards";
import type { IOPinRecord } from "@shared/schema";
import type { SimulationStatus } from "@shared/types/arduino.types";
import type { SourceProject } from "@shared/source-project";
import { parseStaticIORegistryProject } from "@shared/io-registry-parser";
import { getEffectiveIoRegistry } from "@/lib/io-registry-state";

/** The pins of the Uno the empty registry lists: digital 0–13 and analog A0–A5. */
const DIGITAL_PIN_COUNT = 14;
const ANALOG_PIN_COUNT = 6;

/** How long the static analysis waits after the last edit. */
export const STATIC_REGISTRY_DEBOUNCE_MS = 300;

/** The registry before any analysis: the Uno's digital pins 0–13 and analog pins A0–A5, all unused. */
export function emptyIoRegistry(): IOPinRecord[] {
  const pins: IOPinRecord[] = [];
  for (let i = 0; i < DIGITAL_PIN_COUNT; i++) pins.push({ pin: String(i), defined: false, usedAt: [] });
  for (let i = 0; i < ANALOG_PIN_COUNT; i++) pins.push({ pin: `A${i}`, defined: false, usedAt: [] });
  return pins;
}

/**
 * The two registries of the page: the static analysis of the source and the runtime snapshot of the
 * current run. They have separate lifecycles; `useIoRegistryView` selects what the page shows.
 */
export function useIoRegistryState() {
  const [staticIoRegistry, setStaticIoRegistry] = useState<IOPinRecord[]>(emptyIoRegistry);
  const [runtimeIoRegistry, setRuntimeIoRegistry] = useState<IOPinRecord[] | null>(null);
  const resetStaticIoRegistry = useCallback(() => setStaticIoRegistry(emptyIoRegistry()), []);
  return { staticIoRegistry, setStaticIoRegistry, resetStaticIoRegistry, runtimeIoRegistry, setRuntimeIoRegistry } as const;
}

interface IoRegistryViewOptions {
  readonly registries: ReturnType<typeof useIoRegistryState>;
  readonly sourceProject: SourceProject | null;
  readonly boardId: BoardId | undefined;
  /** A finished compile analyzes again, even when the source did not change. */
  readonly compilationStatus: string;
  readonly simulationStatus: SimulationStatus;
}

/**
 * Keeps the static analysis current (debounced after edits, again after each compile), drops the
 * runtime snapshot once the run is over, and returns the registry the page shows.
 */
export function useIoRegistryView({ registries, sourceProject, boardId, compilationStatus, simulationStatus }: IoRegistryViewOptions): IOPinRecord[] {
  const { staticIoRegistry, setStaticIoRegistry, runtimeIoRegistry, setRuntimeIoRegistry } = registries;

  useEffect(() => {
    const timer = setTimeout(() => {
      const options = boardId ? { board: boardId } : {};
      setStaticIoRegistry(sourceProject ? parseStaticIORegistryProject(sourceProject, options) : []);
    }, STATIC_REGISTRY_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [sourceProject, boardId, compilationStatus, setStaticIoRegistry]);

  // A stopped or reset run must not leak its last snapshot into the next idle view.
  useEffect(() => {
    if (simulationStatus === "idle") setRuntimeIoRegistry(null);
  }, [simulationStatus, setRuntimeIoRegistry]);

  return useMemo(
    () => getEffectiveIoRegistry(staticIoRegistry, runtimeIoRegistry, simulationStatus, boardId),
    [staticIoRegistry, runtimeIoRegistry, simulationStatus, boardId],
  );
}
