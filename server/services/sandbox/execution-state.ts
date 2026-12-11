/**
 * State and configuration of one sandbox execution, shared by the ExecutionManager and its phases
 * (execution-phases/*). Kept apart from the manager so the phases do not import it back.
 */
import type { IOPinRecord } from "@shared/schema";
import type { PinStateChange } from "@shared/types/arduino.types";
import type { IProcessController } from "../process-controller";
import type { PinStateBatcher } from "../pin-state-batcher";
import type { SerialOutputBatcher } from "../serial-output-batcher";
import type { OutputCollector } from "../output-collector";
import type { RuntimeTextLimiter } from "./runtime-text-limiter";
import { config } from "../../config";

export enum SimulationState {
  STOPPED = "stopped",
  STARTING = "starting",
  RUNNING = "running",
  PAUSED = "paused",
  ERROR = "error",
}

export const SANDBOX_CONFIG = {
  dockerImage: config.sandbox.dockerImage,
  useDocker: config.serverMode === "docker",
  maxMemoryMB: config.sandbox.resources.memoryMB,
  cpuLimit: config.sandbox.resources.cpuLimit,
  pidsLimit: config.sandbox.resources.pidsLimit,
  maxExecutionTimeSec: config.sandbox.resources.maxExecutionTimeSec,
  maxOutputBytes: config.sandbox.resources.maxOutputBytes,
};

// Type aliases for callbacks
// Output / error / pin state callbacks (from sandbox runner to consumers)
export type OutputCallback = (line: string, isComplete?: boolean) => void;
export type PinStateCallback = (pin: number, type: PinStateChange, value: number) => void;
export type ErrorCallback = (line: string) => void;

export interface TelemetryMetrics {
  timestamp: number;
  intendedPinChangesPerSecond: number;
  actualPinChangesPerSecond: number;
  droppedPinChangesPerSecond: number;
  batchesPerSecond: number;
  avgStatesPerBatch: number;
  serialOutputPerSecond: number;
  serialBytesPerSecond: number;
  serialBytesTotal: number;
  serialIntendedBytesPerSecond: number;
  serialDroppedBytesPerSecond: number;
}

export type TelemetryCallback = (metrics: TelemetryMetrics) => void;

export type ProcessMessage =
  | { type: "pinState"; data: { pin: number; stateType: PinStateChange; value: number } }
  | { type: "output"; data: { line: string; isComplete?: boolean } }
  | { type: "error"; data: { line: string } };

export type IORegistryCallback = (registry: IOPinRecord[], baudrate: number | undefined, reason?: string) => void;

// Nullable type aliases
type Nullable<T> = T | null;

export interface ExecutionState {
  outputBuffer: string;
  outputBufferIndex: number;
  isSendingOutput: boolean;
  totalOutputBytes: number;
  messageQueue: ProcessMessage[];
  pauseStartTime: Nullable<number>;
  totalPausedTime: number;
  isCompiling: boolean;
  currentSketchDir: Nullable<string>;
  currentRegistryFile: Nullable<string>;
  processStartTime: Nullable<number>;
  onOutputCallback: Nullable<OutputCallback>;
  pinStateCallback: Nullable<PinStateCallback>;
  errorCallback: Nullable<ErrorCallback>;
  telemetryCallback: Nullable<TelemetryCallback>;
  ioRegistryCallback?: IORegistryCallback;
  pinStateBatcher: Nullable<PinStateBatcher>;
  serialOutputBatcher: Nullable<SerialOutputBatcher>;
  backpressurePaused: boolean;
  baudrate: number;
  stderrFallbackBuffer: string;
  flushTimer: Nullable<NodeJS.Timeout>;
  state: SimulationState;
  processKilled: boolean;
  pendingCleanup: boolean;
  processController: IProcessController;
  currentContainerName?: string;
  terminationRequested?: boolean;
  dockerAvailable?: boolean;
  dockerImageBuilt?: boolean;
  outputCollector?: OutputCollector;
  /** Increments with every run on this state; a run whose number is no longer current is stale. */
  runGeneration?: number;
  /** Aborted when the current run is stopped or superseded. */
  runAbort?: AbortController | null;
  /** Budget of the current run for sketch-controlled runtime text lines. */
  runtimeTextLimiter?: RuntimeTextLimiter | null;
  /** Receives the runtime's [[TIME_FROZEN]] acknowledgement while a pause waits for it. */
  onTimeFrozen?: ((pause: number) => void) | null;
}

