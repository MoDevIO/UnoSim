import type { IOPinRecord } from "@shared/schema";
import type { PinStateChange } from "@shared/types/arduino.types";
import type { PinStateBatch } from "./pin-state-batcher";
import type { PerformanceMetrics } from "./registry-manager";

interface RunSketchCallbacks {
  onOutput: (line: string, isComplete?: boolean) => void;
  onError: (line: string) => void;
  onExit: (code: number | null) => void;
  onCompileError?: (error: string) => void;
  onCompileSuccess?: () => void;
  onCompileQueued?: () => void;
  onPinState?: (pin: number, type: PinStateChange, value: number) => void;
  onIORegistry?: (
    registry: IOPinRecord[],
    baudrate?: number,
    reason?: string,
  ) => void;
  onTelemetry?: (metrics: PerformanceMetrics) => void;
  onPinStateBatch?: (batch: PinStateBatch) => void;
}

export interface RunSketchOptions extends RunSketchCallbacks {
  code: string;
  headers?: Array<{ name: string; content: string }>;
  entryFile?: string;
  timeoutSec?: number;
  tempDir?: string;
  /** Optional tracing context; `subject` also spreads sandbox-start slots fairly across users. */
  context?: { sessionId?: string; label?: string; subject?: string };
}
