// execution-phases/timeout-phase.ts
// The timeout of a started run: schedules it, ends the running execution,
// reports the timeout and removes the run's Docker container, if any.

import type { Logger } from "@shared/logger";
import type { ProcessExecution } from "../../process-execution-port";
import type { ExecutionState } from "../execution-state";
import { cleanupExecutionContainer } from "./cleanup-phase";

interface TimeoutScheduler {
  schedule(timeoutMs: number | null, callback: () => void): void;
}

interface TimeoutCallbacks {
  onOutput: (line: string, isComplete?: boolean) => void;
}

export interface TimeoutDependencies {
  processExecutor: ProcessExecution;
  logger: Logger;
}

/** Ends the running execution. */
export function abortExecution(state: ExecutionState, signal: NodeJS.Signals = "SIGKILL"): void {
  state.processController.kill(signal);
}

/** Handles an expired execution timeout. */
export function handleExecutionTimeout(
  executionTimeout: number | undefined,
  state: ExecutionState,
  callbacks: TimeoutCallbacks,
  deps: TimeoutDependencies,
): void {
  abortExecution(state);
  callbacks.onOutput(`--- Simulation timeout (${executionTimeout}s) ---`, true);

  void cleanupExecutionContainer(state, deps);
}

/** Schedules the execution timeout with the TimeoutManager. */
export function scheduleExecutionTimeout(
  timeoutManager: TimeoutScheduler,
  executionTimeout: number | undefined,
  state: ExecutionState,
  callbacks: TimeoutCallbacks,
  deps: TimeoutDependencies,
): void {
  const timeoutMs = executionTimeout && executionTimeout > 0 ? executionTimeout * 1000 : null;

  timeoutManager.schedule(timeoutMs, () => {
    handleExecutionTimeout(executionTimeout, state, callbacks, deps);
  });
}
