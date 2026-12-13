import type { IProcessController } from "../../process-controller";
import { getgid, getuid } from "node:process";
import { SANDBOX_CONFIG, type ExecutionState } from "../execution-state";
import type { SimulationState } from "../../simulation-state-machine";
import { DockerCommandBuilder } from "../../docker-command-builder";
import { config } from "../../../config";
import { SANDBOX_OWNER_LABEL, sandboxOwner } from "../orphan-sweep";

/** Moves the execution to a new simulation state; false when the transition is not allowed. */
export type TransitionToFn = (state: ExecutionState, newState: SimulationState) => boolean;

/** What the local start needs: only the process controller and the state transition. */
export interface LocalStartContext {
  processController: IProcessController;
  transitionTo: TransitionToFn;
}

/** What the Docker start needs: only the process controller and the state transition. */
export interface DockerStartContext {
  processController: IProcessController;
  transitionTo: TransitionToFn;
}

/** The run's sketch directory, container name and extra labels. */
export interface DockerStartParams {
  sketchDir: string;
  containerName: string;
  labels?: string[];
}

/**
 * Starts the local simulation process, records its start time and moves the
 * execution to RUNNING. Compiling (prepare phase), the event handlers (stream
 * phase) and the cleanup (cleanup phase) are not part of it.
 */
export async function runLocalStart(
  exeFile: string,
  state: ExecutionState,
  context: LocalStartContext,
): Promise<void> {
  const { processController, transitionTo } = context;

  state.processController.clearListeners();
  await processController.spawn(exeFile);
  state.processStartTime = Date.now();
  transitionTo(state, "running");
}

/**
 * Builds the Docker command, starts the container that compiles and runs the
 * sketch, and records the start time. The container compiles first: the
 * execution moves to RUNNING only at the [[RUNTIME_START]] marker, in
 * DockerManager. Acquiring the start slot (gatekeeper), the stream handlers
 * (stream phase) and the cleanup on close (cleanup phase) are not part of it.
 */
export async function runDockerStart(
  params: DockerStartParams,
  state: ExecutionState,
  context: DockerStartContext,
): Promise<string[]> {
  const { processController } = context;
  const user = typeof getuid === "function" && typeof getgid === "function"
    ? `${getuid()}:${getgid()}`
    : undefined;

  const dockerArgs = DockerCommandBuilder.buildSecureRunCommand({
    sketchDir: params.sketchDir,
    user,
    memoryMB: SANDBOX_CONFIG.maxMemoryMB,
    cpuLimit: SANDBOX_CONFIG.cpuLimit,
    pidsLimit: SANDBOX_CONFIG.pidsLimit,
    imageName: SANDBOX_CONFIG.dockerImage,
    command: DockerCommandBuilder.buildCompileAndRunCommand(config.sandbox.maxLifetimeSeconds),
    containerName: params.containerName,
    labels: [`${SANDBOX_OWNER_LABEL}=${sandboxOwner()}`, ...(params.labels ?? [])],
  });

  state.processController.clearListeners();
  await processController.spawn("docker", dockerArgs);
  state.processStartTime = Date.now();
  return dockerArgs;
}
