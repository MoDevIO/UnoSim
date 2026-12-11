import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, type MutableRefObject, type RefObject } from "react";
import type { LibraryRequirement } from "@shared/libraries";
import { type UseMutationResult } from "@tanstack/react-query";
import { Logger } from "@shared/logger";
import type { IOPinRecord, OutputLine, ParserMessage } from "@shared/schema";
import { holdsServerSimulation, type SimulationStatus } from "@shared/types/arduino.types";
import type { BoardId, RuntimeKind } from "@shared/boards";
import type { CompilationStatus, CompilationResultType } from "@/types/compilation.types";
import type { DebugMessage, DebugProtocol, DebugSender } from "@/hooks/use-debug-console";
import { useSimulatorControllerState } from "./use-simulator-controller-state";
import type { IncomingArduinoMessage, CompileConfig, CompileResult, CompilerError } from "@/types/websocket";
import { useUiFeedbackAdapter } from "./use-ui-feedback-adapter";
import { useCompileController } from "./use-compile-controller";
import { useSimulationController, type RunControl, type SimulationControllerResult } from "./use-simulation-controller";
import type { BrowserCommandLog } from "@/lib/runtime/run-commands";
import { buildCompileCommand, type CompileCommand } from "./compile-command-builder";
import type { SourceProject } from "@shared/source-project";
import type { ServerCapabilities } from "@/lib/server-capabilities";

const logger = new Logger("useCompileAndRun");

/** Tracks the Docker/sandbox GCC compile phase for granular UI feedback. */
export type DockerGccPhase = "idle" | "queued" | "active";

/** Arduino CLI status type */
export type CliStatus = "idle" | "compiling" | "success" | "error";

/** Resets Arduino CLI status to idle after the standard 2-second delay. */
function scheduleCliIdle(setArduinoCliStatus: (s: "idle" | "compiling" | "success" | "error") => void) {
  setTimeout(() => {
    setArduinoCliStatus("idle");
  }, 2000);
}

/** Determines where the current code came from (fixes S3776 — extracted from handleCompileAndStart). */
function determineCodeSource(
  editorRef: { current: { getValue: () => string } | null },
  tabs: Array<{ content: string }>,
): "editor" | "tabs" | "state" {
  if (editorRef.current) return "editor";
  if (tabs[0]?.content) return "tabs";
  return "state";
}

export type SetState<T> = (value: T | ((prev: T) => T)) => void;

export type DebugMessageParams = {
  source: DebugSender;
  type: string;
  data: string;
  protocol?: DebugProtocol;
};

// parameters for compile portion (same as old UseCompilationParams)
export type CompileAndRunParams = {
  readonly capabilities?: ServerCapabilities;
  editorRef: RefObject<{ getValue: () => string } | null>;
  tabs: Array<{ id: string; name: string; path?: string; content: string }>;
  activeTabId: string | null;
  code: string;
  /** Synchronously tracks the latest editor value during batched updates. */
  codeRef?: { current: string };
  sourceProject?: SourceProject | null;
  setSerialOutput: SetState<OutputLine[]>;
  clearSerialOutput: () => void;
  setParserMessages: SetState<ParserMessage[]>;
  setParserPanelDismissed: SetState<boolean>;
  resetPinUI: (opts?: { keepDetected?: boolean }) => void;
  /** Runtime snapshot setter; null means no snapshot for the current run yet. */
  setIoRegistry: SetState<IOPinRecord[] | null>;
  setIsModified: SetState<boolean>;
  setDebugMessages: SetState<DebugMessage[]>;
  /** Clear simulation traffic without deleting independent Tutor traces, when supported by the host. */
  resetSimulationDebugMessages?: () => void;
  addDebugMessage: (params: DebugMessageParams) => void;
  ensureBackendConnected: (reason: string) => boolean;
  isBackendUnreachableError: (error: unknown) => boolean;
  triggerErrorGlitch: () => void;
  toast: (args: {
    title: string;
    description?: string;
    variant?: "destructive";
  }) => void;

  // simulation-specific inputs (some overlap allowed)
  sendMessage: (message: IncomingArduinoMessage) => boolean;
  // changed to boolean return so callers know if the frame was actually sent
  sendMessageImmediate?: (message: IncomingArduinoMessage) => boolean;
  /** Logs a serial or pin command the browser runtime took. */
  logBrowserCommand?: BrowserCommandLog;
  serialEventQueueRef: MutableRefObject<Array<{ payload: IncomingArduinoMessage; receivedAt: number }>>;
  pendingPinConflicts: number[];
  setPendingPinConflicts: SetState<number[]>;
  isModified?: boolean; // duplicated with compile side
  handleCompileAndStart?: () => void; // used by reset
  /** The runtime of the next run (plan P3.1 selection); the host mock when not given. */
  runtimeKind?: RuntimeKind;
  /** The selected board (Tools → Board): compiled for and started on. */
  boardId?: BoardId;
  /** The project's direct library requirements, sent with every compile (SSOT Libraries §4). */
  libraries?: readonly LibraryRequirement[];
  /** Why the library selection may not run with this board and engine (SSOT Libraries §9); undefined lets it start. */
  startBlockReason?: () => string | undefined;
  /** The host mock can take over when the browser emulation has no image to run. */
  hostMockUsable?: boolean;
  startSimulationRef?: MutableRefObject<(() => void) | null>;
};

type CompileSourceParams = Pick<
  CompileAndRunParams,
  "sourceProject" | "tabs" | "activeTabId" | "editorRef" | "code" | "codeRef"
>;

function resolveCompileCommand(params: CompileSourceParams): CompileCommand {
  if (params.sourceProject) return buildCompileCommand(params.sourceProject);

  if (params.sourceProject === null) {
    if (params.tabs.length === 0) {
      return buildCompileCommand({
        entryFile: "sketch.ino",
        files: {
          "sketch.ino": params.codeRef ? params.codeRef.current : params.code,
        },
      });
    }
    return { code: "", headers: [], entryFile: undefined };
  }

  if (params.activeTabId === params.tabs[0]?.id && params.editorRef.current) {
    let mainSketchCode: string;
    try {
      mainSketchCode = params.editorRef.current.getValue();
    } catch {
      mainSketchCode = params.tabs[0]?.content || params.code;
    }
    return {
      code: mainSketchCode,
      headers: buildCompileCommand(mainSketchCode, params.tabs).headers,
    };
  }

  const mainSketchCode = params.tabs[0]?.content || params.code;
  return {
    code: mainSketchCode,
    headers: buildCompileCommand(mainSketchCode, params.tabs).headers,
  };
}

interface UseCompileAndRunResult {
  /* compilation state & helpers */
  compilationStatus: CompilationStatus;
  setCompilationStatus: SetState<CompilationStatus>;
  arduinoCliStatus: CliStatus;
  setArduinoCliStatus: SetState<CliStatus>;
  hasCompilationErrors: boolean;
  setHasCompilationErrors: SetState<boolean>;
  compilerErrors: CompilerError[];
  setCompilerErrors: SetState<CompilerError[]>;
  lastCompilationResult: CompilationResultType;
  setLastCompilationResult: SetState<CompilationResultType>;
  cliOutput: string;
  setCliOutput: SetState<string>;
  compileMutation: UseMutationResult<CompileResult, unknown, CompileConfig, unknown>;
  handleCompile: () => void;
  handleCompileAndStart: () => void;
  handleClearCompilationOutput: () => void;
  clearOutputs: () => void;

  /* simulation state & helpers */
  simulationStatus: SimulationStatus;
  /** The run as the page reports to it; the controller owns its state (SSOT SimulationRuntime §3b). */
  run: RunControl;
  /** Serial input and pin values for the current run, to whichever runtime runs it. */
  commands: SimulationControllerResult["commands"];
  hasCompiledOnce: boolean;
  setHasCompiledOnce: SetState<boolean>;
  simulationTimeout: number;
  setSimulationTimeout: SetState<number>;
  /** Docker/sandbox GCC compile phase for granular button feedback. */
  dockerGccPhase: DockerGccPhase;
  setDockerGccPhase: SetState<DockerGccPhase>;
  startMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  stopMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  pauseMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  resumeMutation: UseMutationResult<{ success: boolean }, unknown, void, unknown>;
  handleStart: () => void;
  handleStop: () => void;
  handlePause: () => void;
  handleResume: () => void;
  handleReset: () => void;
  /** Drops the latest build (its flash image) and the compile state: after a board change nothing built for the old board may run. */
  discardBuild: () => void;

  /* compatibility helpers */
  startSimulation: () => void;
  startSimulationRef: MutableRefObject<(() => void) | null>;
  suppressAutoStopOnce: () => void;
  /** Call before replacing the workspace or externally loading code. */
  invalidatePendingStart: () => void;
}

export function useCompileAndRun(params: CompileAndRunParams): UseCompileAndRunResult {
  const controllerState = useSimulatorControllerState();
  const artifactSinkRef = useRef<((artifact: unknown) => void) | undefined>(undefined);
  const startGeneration = useRef(0);
  const compileOwners = useRef(new WeakMap<CompileConfig, number>());
  const pendingCompileStart = useRef(false);
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** The simulation controller's cancel, set once it exists: a start that waits for the emulator is pending too. */
  const cancelControllerStart = useRef<(() => void) | undefined>(undefined);
  /** The standalone Compile in flight, whose "compiling" indicator an invalidation has to take back. */
  const standaloneCompile = useRef<CompileConfig | null>(null);
  const { setCompilationStatus: setStateCompilationStatus, setArduinoCliStatus: setStateCliStatus } = controllerState;
  const invalidatePendingStart = useCallback(() => {
    startGeneration.current++;
    cancelControllerStart.current?.();
    if (standaloneCompile.current) {
      standaloneCompile.current = null;
      setStateCliStatus("idle");
    }
    if (pendingCompileStart.current) {
      setStateCompilationStatus("ready");
      setStateCliStatus("idle");
      pendingCompileStart.current = false;
    }
    if (resetTimer.current !== null) clearTimeout(resetTimer.current);
    resetTimer.current = null;
  }, [setStateCompilationStatus, setStateCliStatus]);
  const isCompileResultCurrent = useCallback((payload: CompileConfig) => {
    const owner = compileOwners.current.get(payload);
    return owner === undefined || owner === startGeneration.current;
  }, []);

  // Workspace identity excludes editor contents and the selected tab: ordinary
  // navigation/edits keep the captured compile snapshot semantics.
  const workspaceIdentity = JSON.stringify([
    params.tabs.map((tab) => [tab.id, tab.path ?? tab.name]),
    params.sourceProject?.entryFile,
  ]);
  useLayoutEffect(() => {
    invalidatePendingStart();
  }, [workspaceIdentity, invalidatePendingStart]);
  useEffect(() => invalidatePendingStart, [invalidatePendingStart]);

  // ------------------------------------------------------------
  // UI Feedback Adapter (extrahiert für Schritt 1 von Phase 2.1)
  // ------------------------------------------------------------
  const uiFeedback = useUiFeedbackAdapter({
    toast: params.toast,
    addDebugMessage: params.addDebugMessage,
    triggerErrorGlitch: params.triggerErrorGlitch,
    setCliOutput: controllerState.setCliOutput,
    setPendingPinConflicts: params.setPendingPinConflicts,
  });

  // ------------------------------------------------------------
  // Compile Controller (extrahiert für Schritt 2 von Phase 2.1)
  // ------------------------------------------------------------
  const {
    compilationStatus,
    setCompilationStatus,
    arduinoCliStatus,
    setArduinoCliStatus,
    hasCompilationErrors,
    setHasCompilationErrors,
    compilerErrors,
    setCompilerErrors,
    lastCompilationResult,
    setLastCompilationResult,
    cliOutput,
    setCliOutput,
    compileMutation,
    handleCompile,
    handleClearCompilationOutput,
    clearOutputs,
  } = useCompileController({
    ...controllerState,
    capabilities: params.capabilities,
    ...(params.boardId ? { boardId: params.boardId } : {}),
    ...(params.libraries ? { libraries: params.libraries } : {}),
    isCompileResultCurrent,
    // A standalone Compile belongs to the project it was started for: replacing the project ends it, like a compile-to-start.
    claimCompile: (payload) => {
      compileOwners.current.set(payload, startGeneration.current);
      standaloneCompile.current = payload;
    },
    onCompileSettled: (payload) => {
      if (standaloneCompile.current === payload) standaloneCompile.current = null;
    },
    onCompileResult: (data) => artifactSinkRef.current?.(data.success ? data.artifact : undefined),
    // Callbacks
    setParserMessages: params.setParserMessages,
    setParserPanelDismissed: params.setParserPanelDismissed,
    setIoRegistry: params.setIoRegistry,
    setIsModified: params.setIsModified,
    resetPinUI: params.resetPinUI,

    // UI Feedback
    uiFeedback: {
      logCompileRequest: uiFeedback.logCompileRequest,
      logCompilationSuccess: uiFeedback.logCompilationSuccess,
      logCompilationError: uiFeedback.logCompilationError,
      triggerCompileErrorGlitch: uiFeedback.triggerCompileErrorGlitch,
      showCompileSuccessToast: uiFeedback.showCompileSuccessToast,
      showCompileErrorToast: uiFeedback.showCompileErrorToast,
      showBackendUnreachableToast: uiFeedback.showBackendUnreachableToast,
      showCompilationFailedWithErrorsToast: uiFeedback.showCompilationFailedWithErrorsToast,
      showNoCodeToast: uiFeedback.showNoCodeToast,
      setCompileSuccessOutput: uiFeedback.setCompileSuccessOutput,
      setCompileErrorOutput: uiFeedback.setCompileErrorOutput,
    },
    isBackendUnreachableError: params.isBackendUnreachableError,

    // Editor
    editorRef: params.editorRef,
    tabs: params.tabs,
    activeTabId: params.activeTabId,
    code: params.code,
    sourceProject: params.sourceProject,

    // Simulation coordination
    clearSerialOutput: params.clearSerialOutput,
    setSerialOutput: params.setSerialOutput,
  });

  // Opening another tab changes the shown `code`, not the source of the run.
  // The library selection belongs to the source of a run like the files (SSOT Libraries §11).
  const sourceSignature = useMemo(
    () => (params.sourceProject ? JSON.stringify([Object.values(params.sourceProject.files), params.libraries ?? []]) : undefined),
    [params.sourceProject, params.libraries],
  );

  const simulation = useSimulationController({
    onStartOrStop: invalidatePendingStart,
    ...(sourceSignature === undefined ? {} : { sourceSignature }),
    ...(params.runtimeKind ? { runtimeKind: params.runtimeKind } : {}),
    ...(params.boardId ? { board: params.boardId } : {}),
    ...(params.hostMockUsable === undefined ? {} : { hostMockUsable: params.hostMockUsable }),
    ...(params.startBlockReason ? { startBlockReason: params.startBlockReason } : {}),
    code: params.code,
    hasCompilationErrors,
    isModified: params.isModified,
    ensureBackendConnected: params.ensureBackendConnected,
    capabilities: params.capabilities,
    sendMessage: params.sendMessage,
    sendMessageImmediate: params.sendMessageImmediate,
    ...(params.logBrowserCommand ? { logBrowserCommand: params.logBrowserCommand } : {}),
    resetPinUI: params.resetPinUI,
    clearOutputs,
    serialEventQueueRef: params.serialEventQueueRef,
    pendingPinConflicts: params.pendingPinConflicts,
    startSimulationRef: params.startSimulationRef,
    uiFeedback,
  });

  artifactSinkRef.current = simulation.setCompiledArtifact;
  cancelControllerStart.current = simulation.cancelPendingStart;

  // Expose a test-only setter so E2E tests can inject the REST-compiled code
  // into the simulation controller before starting a simulation.
  const { setCompiledCode, setCompiledHeaders, setCompiledArtifact } = simulation;
  useEffect(() => {
    if (import.meta.env.DEV) {
      (globalThis as Record<string, unknown>).__SET_LAST_COMPILED_CODE__ = (code: string, headers: Array<{ name: string; content: string }> = []) => {
        setCompiledCode(code);
        setCompiledHeaders?.(headers);
      };
      // Same for the flash image of the browser emulation (the `artifact` field of a compile result).
      (globalThis as Record<string, unknown>).__SET_LAST_COMPILED_ARTIFACT__ = (artifact: unknown) => {
        setCompiledArtifact(artifact);
      };
      return () => {
        delete (globalThis as Record<string, unknown>).__SET_LAST_COMPILED_CODE__;
        delete (globalThis as Record<string, unknown>).__SET_LAST_COMPILED_ARTIFACT__;
      };
    }
  }, [setCompiledCode, setCompiledHeaders, setCompiledArtifact]);

  const handleCompileAndStart = useCallback(() => {
    invalidatePendingStart();
    const generation = startGeneration.current;
    if (
      params.capabilities &&
      (!params.capabilities.canCompile || !params.capabilities.canSimulate)
    ) return;
    if (!params.ensureBackendConnected("Start simulation")) {
      simulation.run.end();
      return;
    }
    // Compile/Upload is a start path: a selection the engine does not support does not even compile for it.
    const blocked = params.startBlockReason?.();
    if (blocked) {
      uiFeedback.showStartFailedToast(blocked);
      return;
    }
    if (params.resetSimulationDebugMessages) params.resetSimulationDebugMessages();
    else params.setDebugMessages([]);

    const { code: mainSketchCode, headers, entryFile } = resolveCompileCommand(params);

    if (!mainSketchCode || mainSketchCode.trim().length === 0) {
      uiFeedback.showNoCodeToast();
      return;
    }
    // Compile/Upload restarts: the connection may own only one lifecycle.
    if (holdsServerSimulation(simulation.simulationStatus)) {
      simulation.stopSimulationImmediately();
    }

    // Build payload
    logger.info(`[CLIENT] Compile & Start with ${headers.length} headers`);
    logger.info(`[CLIENT] Code length: ${mainSketchCode.length} bytes`);

    // Determine code source (editor > tabs > state)
    const codeSource = determineCodeSource(params.editorRef, params.tabs);
    logger.info(`[CLIENT] Main code from: ${codeSource}`);
    logger.info(
      `[CLIENT] Tabs: ${params.tabs
        .map((t) => `${t.name}(${t.content.length}b)`)
        .join(", ")}`,
    );

    // Clear and prepare
    clearOutputs();
    params.resetPinUI();
    setCompilationStatus("compiling");

    // Compile with custom handlers for compile + start flow
    const compilePayload = {
      code: mainSketchCode,
      headers,
      ...(entryFile ? { entryFile } : {}),
      ...(params.boardId ? { board: params.boardId } : {}),
      ...(params.libraries && params.libraries.length > 0 ? { libraries: [...params.libraries] } : {}),
    };
    compileOwners.current.set(compilePayload, generation);
    pendingCompileStart.current = true;
    compileMutation.mutate(compilePayload, {
      onSuccess: (data) => {
        if (generation !== startGeneration.current) return;
        pendingCompileStart.current = false;
        logger.info(`[CLIENT] Compile response: ${JSON.stringify(data, null, 2)}`);

        if (data.success) {
          simulation.setCompiledCode(mainSketchCode);
          simulation.setCompiledHeaders?.(headers);
          simulation.setCompiledEntryFile?.(entryFile);
          // The server reports the end of the compile through the simulation start; a browser run has no such message.
          if (simulation.willStartInBrowser()) setCompilationStatus("success");
          simulation.startSimulation();
          simulation.setHasCompiledOnce(true);
          params.setIsModified(false);
        } else {
          setCompilationStatus("error");
          simulation.run.end();
          uiFeedback.showCompilationFailedWithErrorsToast();
          scheduleCliIdle(setArduinoCliStatus);
        }
      },
      onError: () => {
        if (generation !== startGeneration.current) return;
        pendingCompileStart.current = false;
        setCompilationStatus("error");
        simulation.run.end();
        uiFeedback.showCompilationFailedWithErrorsToast();
        scheduleCliIdle(setArduinoCliStatus);
      },
    });
  }, [params, clearOutputs, compileMutation, simulation, uiFeedback, invalidatePendingStart, setCompilationStatus, setArduinoCliStatus]);

  const discardBuild = useCallback(() => {
    invalidatePendingStart();
    simulation.setCompiledArtifact(undefined);
    setCompilationStatus("ready");
    setArduinoCliStatus("idle");
  }, [invalidatePendingStart, simulation, setCompilationStatus, setArduinoCliStatus]);

  const handleReset = useCallback(() => {
    invalidatePendingStart();
    // Browser emulation: a CPU reset, no compiling again, when code and board are unchanged.
    if (!params.isModified && simulation.resetWithoutCompile()) {
      uiFeedback.showResettingToast();
      return;
    }
    if (params.capabilities && !params.capabilities.canSimulate) return;
    if (!params.ensureBackendConnected("Reset simulation")) return;
    if (holdsServerSimulation(simulation.simulationStatus)) simulation.handleStop();
    clearOutputs();
    params.resetPinUI({ keepDetected: true });

    uiFeedback.showResettingToast();

    const generation = startGeneration.current;
    resetTimer.current = setTimeout(() => {
      resetTimer.current = null;
      if (generation === startGeneration.current) handleCompileAndStart();
    }, 100);
  }, [clearOutputs, params, handleCompileAndStart, simulation, uiFeedback, invalidatePendingStart]);

  return {
    compilationStatus,
    setCompilationStatus,
    arduinoCliStatus,
    setArduinoCliStatus,
    hasCompilationErrors,
    setHasCompilationErrors,
    compilerErrors,
    setCompilerErrors,
    lastCompilationResult,
    setLastCompilationResult,
    cliOutput,
    setCliOutput,
    compileMutation,
    handleCompile: () => {
      invalidatePendingStart();
      handleCompile();
    },
    handleCompileAndStart,
    handleClearCompilationOutput,
    clearOutputs,

    simulationStatus: simulation.simulationStatus,
    run: simulation.run,
    commands: simulation.commands,
    hasCompiledOnce: simulation.hasCompiledOnce,
    setHasCompiledOnce: simulation.setHasCompiledOnce,
    simulationTimeout: simulation.simulationTimeout,
    setSimulationTimeout: simulation.setSimulationTimeout,
    dockerGccPhase: controllerState.dockerGccPhase,
    setDockerGccPhase: controllerState.setDockerGccPhase,
    startMutation: {
      ...simulation.startMutation,
      mutate: (...args) => {
        invalidatePendingStart();
        simulation.startMutation.mutate(...args);
      },
      mutateAsync: (...args) => {
        invalidatePendingStart();
        return simulation.startMutation.mutateAsync(...args);
      },
    },
    stopMutation: {
      ...simulation.stopMutation,
      mutate: (...args) => {
        invalidatePendingStart();
        simulation.stopMutation.mutate(...args);
      },
      mutateAsync: (...args) => {
        invalidatePendingStart();
        return simulation.stopMutation.mutateAsync(...args);
      },
    },
    pauseMutation: simulation.pauseMutation,
    resumeMutation: simulation.resumeMutation,
    handleStart: simulation.handleStart,
    handleStop: simulation.handleStop,
    handlePause: simulation.handlePause,
    handleResume: simulation.handleResume,
    handleReset,
    discardBuild,

    startSimulation: simulation.startSimulation,
    startSimulationRef: simulation.startSimulationRef,
    suppressAutoStopOnce: simulation.suppressAutoStopOnce,
    invalidatePendingStart,
  };
}
