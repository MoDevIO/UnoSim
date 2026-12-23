// arduino-simulator.tsx

import { lazy, Suspense, useState, useEffect, useRef, useCallback, useMemo } from "react";

import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useWebSocket } from "@/hooks/use-websocket";
import { useCompileAndRun } from "@/hooks/use-compile-and-run";
import { useSimulatorActions } from "@/hooks/use-simulator-actions";
import { usePinState } from "@/hooks/use-pin-state";
import { useToast } from "@/hooks/use-toast";
import { useBackendHealth } from "@/hooks/use-backend-health";
import { useMobileLayout } from "@/hooks/use-mobile-layout";
import { useDebugMode } from "@/hooks/use-debug-mode-store";
import { readSetting, SHOW_COMPILE_OUTPUT_SETTING } from "@/lib/settings-store";
import { useSerialIO } from "@/hooks/use-serial-io";
import { useSimulatorSerialPanel } from "@/hooks/use-simulator-serial-panel";
import { useSimulatorPinControls } from "@/hooks/use-simulator-pin-controls";
import { useSimulatorUIState } from "@/components/simulator/use-simulator-ui-state";
import { useSimulatorKeyboardShortcuts } from "@/hooks/use-simulator-keyboard-shortcuts";
import { useWebSocketHandler } from "@/hooks/use-websocket-handler";
import { useSimulationStore } from "@/hooks/use-simulation-store";
import { useSketchAnalysis } from "@/hooks/use-sketch-analysis";
import { mergeAnalogPins } from "@/lib/analog-pins";
import { useTelemetryStore } from "@/hooks/use-telemetry-store";
import { useDebugConsole } from "@/hooks/use-debug-console";
import { useEditorCommands } from "@/hooks/use-editor-commands";
import { useFileSystem } from "@/hooks/use-file-system";
import { useSimulatorFileSystem } from "@/hooks/use-simulator-file-system";
import { useSketchDraft } from "@/hooks/use-sketch-draft";
import { useProjectLibraries } from "@/hooks/use-project-libraries";
import { useChangeGuard } from "@/hooks/use-change-guard";
import { LibraryHintsBar } from "@/components/features/project-libraries-controls";
import { downloadNotice } from "@/lib/library-download-notice";
import { DEFAULT_BOARD_ID } from "@shared/boards";
import { useSimulatorExternalControl } from "@/hooks/use-simulator-external-control";
import { useIoRegistryState, useIoRegistryView } from "@/hooks/use-io-registry";
import { useWorkspaceReset } from "@/hooks/use-workspace-reset";
import { useSourceNavigation } from "@/hooks/use-source-navigation";
import { useLibrariesDialog } from "@/hooks/use-libraries-dialog";
import { useLibraryExample } from "@/hooks/use-library-example";
import { useStopOnBoardChange } from "@/hooks/use-stop-on-board-change";
import { buildSourceProject } from "@/lib/source-project";
import { buildCompileCommand } from "@/hooks/compile-command-builder";
import { getServerCapabilities, isSimulateControlDisabled } from "@/lib/server-capabilities";
import { setActiveBoard } from "@/lib/active-board";
import { boardSerialPortCount } from "@shared/board-pins";
import { getRuntimeHub } from "@/lib/runtime/runtime-hub";
import { useSimulationRuntimeSelection } from "@/hooks/use-simulation-runtime";
import { useBrowserRunInfo } from "@/hooks/use-browser-run-info";

import type {
  Sketch,
  ParserMessage,
} from "@shared/schema";
import type { IncomingArduinoMessage } from "@/types/websocket";
import type { DebugMessageParams } from "@/hooks/use-compile-and-run";
import type { TutorSketch } from "@/hooks/use-tutor";
import type { OutputTab } from "@/types/compilation.types";
import type { BoardId } from "@shared/boards";
import { holdsServerSimulation } from "@shared/types/arduino.types";
import { isMac } from "@/lib/platform";
import { detectParentOrigin } from "@/lib/parent-origin";
import { LazyCodeActivityDialog } from "@/components/features/lazy-code-activity-dialog";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";

/** Run commands the simulation controller already writes to the debug log when it issues them. */
const LOGGED_ELSEWHERE: ReadonlySet<string> = new Set(["start_simulation", "stop_simulation", "pause_simulation", "resume_simulation"]);

const LibrariesDialog = lazy(() => import("@/components/features/libraries-dialog").then((module) => ({ default: module.LibrariesDialog })));

export function useArduinoSimulatorPage() {
  const editorRef = useRef<{
    getValue: () => string;
    goToLine?: (line: number) => void;
    insertSuggestionSmartly?: (suggestion: string, line?: number) => void;
    replaceContent?: (text: string) => void;
    focus?: () => void;
  } | null>(null);

  // File system orchestration (currentSketch, code, isModified state)
  const {
    code,
    setCode,
    codeRef,
    isModified,
    hasOnlyDefaultSketch,
    setIsModified,
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    initializeDefaultSketch,
    draftRestoredRef,
    resetToDefaultSketch,
  } = useFileSystem({ sketches: undefined });

  const sourceProject = useMemo(
    () => buildSourceProject(tabs, activeTabId, code),
    [tabs, activeTabId, code],
  );

  // CHANGED: Store OutputLine objects instead of plain strings
  const {
    serialOutput,
    setSerialOutput,
    serialViewMode,
    autoScrollEnabled,
    setAutoScrollEnabled,
    serialInputValue,
    setSerialInputValue,
    showSerialMonitor,
    showSerialPlotter,
    cycleSerialViewMode,
    clearSerialOutput,
    serialPort,
    setSerialPort,
    serialPortCount,
    setSerialPortCount,
    // Baudrate rendering (Phase 3-4)
    renderedSerialOutput, // Use this for SerialMonitor (baudrate-simulated)
    appendSerialOutput,
    setBaudrate: setSerialBaudrate,
    pauseRendering,
    resumeRendering,
    stopRendering,
    appendRenderedText,
  } = useSerialIO();
  const [parserMessages, setParserMessages] = useState<ParserMessage[]>([]);
  // Static analysis and runtime snapshots have separate lifecycles. The
  // effective registry is selected below once the simulation status is known.
  const ioRegistries = useIoRegistryState();
  const { setRuntimeIoRegistry } = ioRegistries;

  const [activeOutputTab, setActiveOutputTab] = useState<OutputTab>("compiler");
  const [showCompilationOutput, setShowCompilationOutput] = useState<boolean>(
    () => readSetting(SHOW_COMPILE_OUTPUT_SETTING),
  );
  const [parserPanelDismissed, setParserPanelDismissed] = useState<boolean>(false);
  const {
    debugMode,
    debugMessages,
    debugDroppedCount,
    resetSimulationDebugMessages,
    setDebugMessages,
    debugMessageFilter,
    setDebugMessageFilter,
    debugViewMode,
    setDebugViewMode,
    debugMessagesContainerRef,
    addDebugMessage,
  } = useDebugConsole(activeOutputTab);

  const {
    pinStates,
    setPinStates,
    resetPinStates,
    enqueuePinEvent,
    batchStats,
  } = useSimulationStore();

  // Pin state management via hook
  const {
    analogPinsUsed,
    setAnalogPinsUsed,
    setDetectedPinModes,
    pendingPinConflicts,
    setPendingPinConflicts,
    pinMonitorVisible,
    resetPinUI,
    pinToNumber,
  } = usePinState({ resetPinStates });

  // Serial view mode state handled by useSerialIO

  // Baud rate (shown in the Tools menu)
  const [baudRate, setBaudRate] = useState<number>(115200);
  const [workerIndex, setWorkerIndex] = useState<number | undefined>(undefined);
  const [workerTotal, setWorkerTotal] = useState<number | undefined>(undefined);

  // Serial input box state handled by useSerialIO

  // File manager hook — instantiated after `handleFilesLoaded` to avoid TDZ (see below)

  // Subscribe to telemetry updates (to re-render when metrics change)
  const telemetryData = useTelemetryStore();

  // Helper to request the global Settings dialog to open (App listens for this event)
  const openSettings = () => {
    try {
      globalThis.dispatchEvent(new CustomEvent("open-settings"));
    } catch {}
  };


  // RX/TX LED activity counters (increment on activity for change detection)
  const [txActivity, setTxActivity] = useState(0);
  const [rxActivity, setRxActivity] = useState(0);
  // Queue for incoming serial_events - use ref to avoid React batching issues
  const serialEventQueueRef = useRef<
    Array<{ payload: IncomingArduinoMessage; receivedAt: number }>
  >([]);
  // Mobile layout (responsive design and panel management)
  const {
    isMobile,
    isTablet,
    isDesktop,
    layoutMode,
    mobilePanel,
    setMobilePanel,
    headerHeight,
    overlayZ,
  } = useMobileLayout();



  const queryClient = useQueryClient();
  const { toast } = useToast();
  const { setDebugMode } = useDebugMode();
  const loadFilesTriggerRef = useRef<(() => void) | null>(null);
  const openLoadFiles = useCallback(() => {
    loadFilesTriggerRef.current?.();
  }, []);
  const renameTriggerRef = useRef<(() => void) | null>(null);
  const openRenameFile = useCallback(() => {
    const trigger = renameTriggerRef.current;
    if (trigger) globalThis.queueMicrotask(trigger);
  }, []);
  // Like Rename: the menu closes first, so its focus return does not close the dialog that may open.
  const newSketchTriggerRef = useRef<(() => void) | null>(null);
  const openNewSketch = useCallback(() => {
    const trigger = newSketchTriggerRef.current;
    if (trigger) globalThis.queueMicrotask(trigger);
  }, []);
  
  
  const {
    isConnected,
    connectionState: wsConnectionState,
    hasEverConnected: wsHasEverConnected,
    sendMessage: sendMessageRaw,
    sendMessageImmediate,
  } = useWebSocket({ receiveMessages: false });

  // Backend health check and recovery
  const {
    backendReachable,
    showErrorGlitch,
    ensureBackendConnected,
    isBackendUnreachableError,
    triggerErrorGlitch,
    serverStatus,
  } = useBackendHealth(queryClient);
  // A running browser emulation keeps its controls while the server is gone.
  const browserRun = useBrowserRunInfo();
  const capabilities = useMemo(
    () => getServerCapabilities(backendReachable, browserRun.active),
    [backendReachable, browserRun.active],
  );

  const runtimeSelection = useSimulationRuntimeSelection();
  // Selected board (Tools → Board): the server's default until the user chooses another.
  const board = runtimeSelection.board?.displayName ?? "Arduino UNO";
  const boardId = runtimeSelection.board?.id;
  // The pin helpers outside the page (pin store, labels, registry table) follow the selected board.
  if (boardId) setActiveBoard(boardId);
  const boardSerialPorts = boardId ? boardSerialPortCount(boardId) : 1;
  // The Tutor sees the project the compiler sees, whatever tab is open, and the selected board.
  const tutorSketch = useMemo<TutorSketch>(
    () => ({ ...(sourceProject ? buildCompileCommand(sourceProject) : { code }), ...(boardId ? { board: boardId } : {}) }),
    [sourceProject, code, boardId],
  );
  useEffect(() => {
    setSerialPortCount(boardSerialPorts);
  }, [boardSerialPorts, setSerialPortCount]);
  // Messages to the server share the offline guard. The run commands (start, stop, pause, resume) are
  // logged where they are issued; every other message (serial input, pin values) is logged here.
  const logOutgoing = useCallback((message: IncomingArduinoMessage) => {
    if (LOGGED_ELSEWHERE.has(message.type)) return;
    addDebugMessage("frontend", message.type, JSON.stringify(message, null, 2), "websocket");
  }, [addDebugMessage]);
  const sendMessage = useCallback((message: IncomingArduinoMessage): boolean => {
    if (!capabilities.canUseRealtimeControls) return false;
    logOutgoing(message);
    return sendMessageRaw(message);
  }, [capabilities, sendMessageRaw, logOutgoing]);
  const sendMessageImmediateGuarded = useCallback((message: IncomingArduinoMessage) => {
    if (!capabilities.canUseRealtimeControls) return false;
    logOutgoing(message);
    return sendMessageImmediate(message);
  }, [capabilities, sendMessageImmediate, logOutgoing]);
  // A browser run takes its commands without the connection; they are logged as the worker's.
  const logBrowserCommand = useCallback((command: string, detail: Record<string, unknown>) => {
    addDebugMessage("frontend", `browser: ${command}`, JSON.stringify({ type: command, ...detail }, null, 2), "worker");
  }, [addDebugMessage]);

  // placeholder for compilation-start callback
  const startSimulationRef = useRef<(() => void) | null>(null);

  /** True once the first real output (serial or pin value/pwm) arrives after simulation starts. */
  const [hasFirstOutput, setHasFirstOutput] = useState(false);


  // Library selection of the open sketch (SSOT Libraries): part of every compile, cleared with a replaced sketch.
  const projectLibraries = useProjectLibraries({
    board: boardId,
    runtime: runtimeSelection.runtimeKind,
    offeredRuntimes: runtimeSelection.usable,
    tabs,
    activeTabId,
    code,
    editorRef,
    setCode,
    setIsModified,
    toast,
  });
  const { replaceLibraries } = projectLibraries;
  const librariesDialog = useLibrariesDialog(editorRef);
  const [activityDiagramOpen, setActivityDiagramOpen] = useState(false);

  const {
    compilationStatus,
    setCompilationStatus,
    setArduinoCliStatus,
    hasCompilationErrors,
    setHasCompilationErrors,
    lastCompilationResult,
    setLastCompilationResult,
    cliOutput,
    setCliOutput,
    compileMutation,
    handleCompile,
    handleCompileAndStart,
    handleClearCompilationOutput,
    clearOutputs,
    dockerGccPhase,
    setDockerGccPhase,
    simulationStatus,
    run,
    commands,
    setHasCompiledOnce,
    simulationTimeout,
    setSimulationTimeout,
    startMutation,
    stopMutation,
    pauseMutation,
    resumeMutation,
    handleStart: controllerHandleStart,
    handleStop: controllerHandleStop,
    handlePause: controllerHandlePause,
    handleResume: controllerHandleResume,
    handleReset: controllerHandleReset,
    discardBuild,
    suppressAutoStopOnce,
    invalidatePendingStart,
  } = useCompileAndRun({
    libraries: projectLibraries.libraries,
    startBlockReason: projectLibraries.startBlockReason,
    ...(runtimeSelection.runtimeKind ? { runtimeKind: runtimeSelection.runtimeKind } : {}),
    ...(boardId ? { boardId } : {}),
    hostMockUsable: runtimeSelection.usable.includes("host-mock"),
    editorRef,
    tabs,
    activeTabId,
    code,
    codeRef,
    sourceProject,
    setSerialOutput,
    clearSerialOutput,
    setParserMessages,
    setParserPanelDismissed,
    resetPinUI,
    setIoRegistry: setRuntimeIoRegistry,
    setIsModified,
    setDebugMessages,
    resetSimulationDebugMessages,
    addDebugMessage: (params: DebugMessageParams) =>
      addDebugMessage(
        params.source,
        params.type,
        params.data,
        params.protocol,
      ),
    ensureBackendConnected,
    capabilities,
    isBackendUnreachableError,
    triggerErrorGlitch,
    toast,
    sendMessage,
    sendMessageImmediate: sendMessageImmediateGuarded,
    logBrowserCommand,
    serialEventQueueRef,
    pendingPinConflicts,
    setPendingPinConflicts,
    isModified,
    startSimulationRef,
  });

  // Centralize simulator actions (start, stop, pause, resume, reset, compile & start)
  // This extracts control logic into a reusable hook for better testability and modularity
  const handleStartAndClearRuntime = useCallback(() => {
    setRuntimeIoRegistry(null);
    controllerHandleStart();
  }, [controllerHandleStart, setRuntimeIoRegistry]);

  const handleStopAndClearRuntime = useCallback(() => {
    setRuntimeIoRegistry(null);
    controllerHandleStop();
  }, [controllerHandleStop, setRuntimeIoRegistry]);

  const handleBoardChange = useCallback((next: BoardId) => runtimeSelection.setBoard(next), [runtimeSelection]);
  useStopOnBoardChange(boardId, simulationStatus, handleStopAndClearRuntime, discardBuild);

  const handleResetAndClearRuntime = useCallback(() => {
    setRuntimeIoRegistry(null);
    controllerHandleReset();
  }, [controllerHandleReset, setRuntimeIoRegistry]);

  const {
    handleStop,
    handlePause,
    handleResume,
    handleReset,
    handleCompileAndStart: actionsCompileAndStart,
  } = useSimulatorActions({
    onStart: handleStartAndClearRuntime,
    onStop: handleStopAndClearRuntime,
    onPause: controllerHandlePause,
    onResume: controllerHandleResume,
    onReset: handleResetAndClearRuntime,
    onCompileAndStart: handleCompileAndStart,
  });

  // Use the memoized compile-and-start from actions for consistent behavior
  const compileAndStartAction = actionsCompileAndStart;



  // Use centralized output panel hook for all output-related state and callbacks

  const { onReplaceAllFiles, onLoadExample } = useWorkspaceReset({
    simulationStatus,
    run,
    invalidatePendingStart,
    replaceLibraries,
    clearOutputs,
    resetPinUI,
    resetStaticIoRegistry: ioRegistries.resetStaticIoRegistry,
    setRuntimeIoRegistry,
    setCompilationStatus,
    setArduinoCliStatus,
    setLastCompilationResult,
    setHasCompiledOnce,
  });

  // The files are kept in the tab's sessionStorage and come back after a reload (decision D-2).
  const { dropRestoredDraft, supersedeRestoredDraft } = useSketchDraft({
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    code,
    setCode,
    setIsModified,
    hasOnlyDefaultSketch,
    draftRestoredRef,
    resetToDefaultSketch,
    toast,
  });

  // Replacing the sketch also clears the library selection, so selected libraries count as work.
  const confirmSketchReplace = !hasOnlyDefaultSketch || projectLibraries.libraries.length > 0;

  const replaceAllFiles = useCallback(() => {
    supersedeRestoredDraft();
    onReplaceAllFiles();
  }, [onReplaceAllFiles, supersedeRestoredDraft]);
  const loadExampleFiles = useCallback(() => {
    supersedeRestoredDraft();
    onLoadExample();
  }, [onLoadExample, supersedeRestoredDraft]);

  const {
    downloadAllFiles,
    replacePrompt,
    answerReplace,
    handleTabClick,
    handleTabAdd,
    handleTabClose,
    handleTabRename,
    handleFilesLoaded,
    handleLoadExample,
  } = useSimulatorFileSystem({
    code,
    setCode,
    isModified,
    setIsModified,
    tabs,
    setTabs,
    activeTabId,
    setActiveTabId,
    initializeDefaultSketch,
    toast,
    onReplaceAllFiles: replaceAllFiles,
    onLoadExample: loadExampleFiles,
  });

  // "Save All Files" stays a source download; the selected libraries are named, not exported (SSOT Libraries §8.1).
  const downloadAllFilesWithNotice = useCallback(async () => {
    if (!(await downloadAllFiles())) return;
    const notice = downloadNotice(projectLibraries.libraries);
    if (notice) toast({ title: "Source files only", description: notice });
  }, [downloadAllFiles, projectLibraries.libraries, toast]);

  const markProject = useChangeGuard([code, tabs, projectLibraries.libraries]);

  const openLibraryExample = useLibraryExample({ markProject, loadExample: handleLoadExample, replaceLibraries, toast });

  const navigateToSourceLocation = useSourceNavigation({ editorRef, tabs, activeTabId, code, openTab: handleTabClick });

  // Fetch default sketch (must come before effects which use it)
  const { data: sketches } = useQuery<Sketch[]>({
    queryKey: ["/api/sketches"],
    retry: 3,
    retryDelay: (attemptIndex) => Math.min(1000 * 2 ** attemptIndex, 30000),
    enabled: backendReachable, // Only query if backend is reachable
  });

  // Initialize default sketch when sketch list becomes available
  useEffect(() => {
    initializeDefaultSketch(sketches);
  }, [initializeDefaultSketch, sketches]);


  // editor commands moved to hook
  const {
    undo,
    redo,
    find,
    selectAll,
    copy,
    cut,
    paste,
    goToLine,
    formatCode,
  } = useEditorCommands(editorRef, {
    toast,
    suppressAutoStopOnce,
    code,
    setCode,
  });

  // Keyboard shortcuts (F5 / Escape / ⌘+U / Debug toggle / Format / New file)
  useSimulatorKeyboardShortcuts({
    isMac,
    simulationStatus,
    compilePending: compileMutation.isPending,
    startPending: startMutation.isPending,
    capabilities,
    handleCompile,
    handleCompileAndStart,
    handleStop,
    handleFormatCode: formatCode,
    handleNewFile: handleTabAdd,
    handleNewSketch: openNewSketch,
    setDebugMode,
    toast,
  });

  // WebSocket message handling (centralized handler for all incoming messages)
  useWebSocketHandler({
    simulationStatus,
    addDebugMessage,
    setRxActivity,
    appendSerialOutput,
    appendRenderedText,
    setSerialOutput,
    setArduinoCliStatus,
    setCliOutput,
    setHasCompilationErrors,
    setLastCompilationResult,
    setShowCompilationOutput,
    setParserPanelDismissed,
    setActiveOutputTab,
    setCompilationStatus,
    run,
    setWorkerIndex,
    setWorkerTotal,
    setDockerGccPhase,
    stopRendering,
    pauseRendering,
    resumeRendering,
    serialEventQueueRef,
    setPinStates,
    setAnalogPinsUsed,
    resetPinUI,
    enqueuePinEvent,
    setIoRegistry: setRuntimeIoRegistry,
    setBaudRate,
    setSerialBaudrate,
    pinToNumber,
    setHasFirstOutput,
    toast,
  });

  // Parse the current code to detect which analog pins are used by name or channel
  // (extracted to `useSketchAnalysis` for testability and reuse)
  const {
    analogPins: _analogPins,
    varMap: _varMap,
    detectedPinModes: _detectedPinModes,
    pendingPinConflicts: _pendingPinConflicts,
  } = useSketchAnalysis(sourceProject, boardId);

  // Mirror results into local state (previously done inside the big useEffect)
  useEffect(() => {
    setDetectedPinModes(_detectedPinModes);
    setPendingPinConflicts(_pendingPinConflicts);
    setAnalogPinsUsed(_analogPins);
  }, [
    _detectedPinModes,
    _pendingPinConflicts,
    _analogPins,
    setDetectedPinModes,
    setPendingPinConflicts,
    setAnalogPinsUsed,
  ]);

  // A start clears the runtime list; the pins the source reads stay operable until the run reports its own.
  const boardAnalogPins = useMemo(() => mergeAnalogPins(_analogPins, analogPinsUsed), [_analogPins, analogPinsUsed]);

  const effectiveIoRegistry = useIoRegistryView({ registries: ioRegistries, sourceProject, boardId, compilationStatus, simulationStatus });

  const { handleSerialSend, handleClearSerialOutput } =
    useSimulatorSerialPanel({
      sendSerial: commands.sendSerial,
      simulationStatus,
      toast,
      setTxActivity,
      setSerialInputValue,
      clearSerialOutput,
      serialPort,
      ensureBackendConnected,
      capabilities,
    });

  const handleSerialInputSend = (lineEnding = "") => {
    if (!serialInputValue.trim()) return;
    handleSerialSend(serialInputValue + lineEnding, serialPort);
  };

  const closeMobilePanel = useCallback(() => {
    if (isMobile) setMobilePanel("code");
  }, [isMobile, setMobilePanel]);

  // Remaining handlers for OutputPanel integration
  const handleInsertSuggestion = useCallback((suggestion: string, line?: number) => {
    const insertSmartly = editorRef.current?.insertSuggestionSmartly;
    if (insertSmartly) {
      suppressAutoStopOnce();
      insertSmartly(suggestion, line);
      toast({
        title: "Suggestion inserted",
        description: "Code added to the appropriate location",
      });
    } else {
      // insertSuggestionSmartly method not available on editor
    }
  }, [suppressAutoStopOnce, toast]);

  // Pin control handlers are extracted into a dedicated hook for better separation of concerns.
  const { handlePinToggle, handleAnalogChange } = useSimulatorPinControls({
    setPin: commands.setPin,
    setAnalog: commands.setAnalog,
    capabilities,
    simulationStatus,
    toast,
    setPinStates,
  });

  const {
    outputPanelRef,
    compilationPanelSize,
    outputPanelMinPercent,
    outputPanelManuallyResizedRef,
    codeSlot,
    compileSlot,
    serialSlot,
  } = useSimulatorUIState({
    boardId,
    code,
    setCode,
    tabs,
    activeTabId,
    handleTabClick,
    handleTabAdd,
    handleTabClose,
    handleTabRename,
    loadFilesTriggerRef,
    renameTriggerRef,
    newSketchTriggerRef,
    handleFilesLoaded,
    handleLoadExample,
    downloadAllFiles: () => {
      void downloadAllFilesWithNotice();
    },
    onExampleLibraries: replaceLibraries,
    onBeginExampleLoad: markProject,
    librariesCount: projectLibraries.libraries.length,
    onOpenLibraries: librariesDialog.openDialog,
    onShowActivityDiagram: () => setActivityDiagramOpen(true),
    activityDiagramDisabled: !capabilities.canCompile,
    // Loaded on first opening, like the libraries dialog.
    activityDiagramDialog: activityDiagramOpen && (
      <LazyCodeActivityDialog open={activityDiagramOpen} onOpenChange={setActivityDiagramOpen} sketch={tutorSketch} />
    ),
    libraryHints: <LibraryHintsBar hints={projectLibraries.hints} onAdd={projectLibraries.addRequirement} />,
    // Loaded on first opening: the dialog is not part of the initial load path.
    librariesDialog: librariesDialog.open && (
      <PanelErrorBoundary name="Libraries dialog" fallback={null}>
      <Suspense fallback={null}>
        <LibrariesDialog
        open={librariesDialog.open}
        onOpenChange={librariesDialog.setOpen}
        boardId={boardId ?? DEFAULT_BOARD_ID}
        boardName={board}
        runtime={runtimeSelection.runtimeKind}
        catalog={projectLibraries.catalog}
        libraries={projectLibraries.libraries}
        activeFile={projectLibraries.activeFile}
        onInclude={(entry) => {
          if (projectLibraries.include(entry)) librariesDialog.closeAfterInclude();
        }}
        onCloseAutoFocus={librariesDialog.returnFocus}
        onInsertInclude={projectLibraries.insertInclude}
        onOpenExample={(exampleId) => void openLibraryExample(exampleId)}
        confirmReplace={confirmSketchReplace}
        />
      </Suspense>
      </PanelErrorBoundary>
    ),
    formatCode,
    editorRef,
    capabilities,
    activeOutputTab,
    parserMessages,
    ioRegistry: effectiveIoRegistry,
    cliOutput,
    hasCompilationErrors,
    lastCompilationResult,
    handleClearCompilationOutput,
    handleInsertSuggestion,
    onPanelClose: closeMobilePanel,
    onNavigateToSource: navigateToSourceLocation,
    renderedSerialOutput,
    serialOutput,
    serialPort,
    setSerialPort,
    serialPortCount,
    isConnected,
    simulationStatus,
    handleSerialSend,
    handleClearSerialOutput,
    showSerialMonitor,
    showSerialPlotter,
    serialViewMode,
    cycleSerialViewMode,
    autoScrollEnabled,
    setAutoScrollEnabled,
    serialInputValue,
    setSerialInputValue,
    handleSerialInputSend,
    baudRate,
    telemetryData,
    showCompilationOutput,
    parserPanelDismissed,
    setShowCompilationOutput,
    setActiveOutputTab,
    setParserPanelDismissed,
    debugMode,
    setDebugMode,
    debugMessages,
    debugDroppedCount,
    setDebugMessages,
    debugMessageFilter,
    setDebugMessageFilter,
    debugViewMode,
    setDebugViewMode,
    debugMessagesContainerRef,
    addDebugMessage,
    isModified,
    confirmSketchReplace,
    toast,
  });

  const externalAllowedOrigin = detectParentOrigin();

  const loadExternalCode = useCallback((nextCode: string) => {
    invalidatePendingStart();
    // A project loaded from outside wins over a restored draft, whose other files would not belong to it.
    dropRestoredDraft();
    setCode(nextCode);
  }, [dropRestoredDraft, invalidatePendingStart, setCode]);

  // The runtime of the current run, or the one the next start will use while idle (the debug bar names it).
  const engine = holdsServerSimulation(simulationStatus) ? (getRuntimeHub().active ?? runtimeSelection.runtimeKind) : runtimeSelection.runtimeKind;

  const { pendingExternalStart } = useSimulatorExternalControl({
    ...(boardId ? { getBoardInfo: () => ({ board: boardId, boardName: board, serialPorts: boardSerialPorts, ...(engine ? { runtime: engine } : {}) }) } : {}),
    allowedOrigin: externalAllowedOrigin,
    backendReachable,
    isConnected,
    compileAndStartAction,
    handleStop,
    handlePause,
    handleResume,
    setCode: loadExternalCode,
    waitForConnection: run.waitForConnection,
    pinCommands: commands,
    pinStates,
    handleSerialSend,
    setSimulationTimeout,
    setActiveOutputTab,
    simulationStatus,
    compilationStatus,
    serverStatus,
  });

  const simControlBusy =
    compileMutation.isPending ||
    startMutation.isPending ||
    stopMutation.isPending ||
    pauseMutation.isPending ||
    resumeMutation.isPending;

  const simulateDisabled = isSimulateControlDisabled({
    canSimulate: capabilities.canSimulate,
    simulationStatus,
    backendReachable,
    isConnected,
    busy: simControlBusy,
    browserRun: getRuntimeHub().active === "browser",
  });

  // Ensure the output panel is visible once a simulation starts so that the
  // output tabs (Compiler / Messages / Registry / Debug) are always accessible.
  useEffect(() => {
    if (simulationStatus === "running") {
      setShowCompilationOutput(true);
    }
  }, [simulationStatus, setShowCompilationOutput]);

  const state = {
    compile: {
      compilationStatus,
      dockerGccPhase,
      simulateDisabled,
      compileMutation,
      handleCompile,
      handleCompileAndStart,
      showCompilationOutput,
      setShowCompilationOutput,
      setParserPanelDismissed,
      hasFirstOutput,
    },
    simulation: {
      simulationStatus,
      startMutation,
      stopMutation,
      pauseMutation,
      resumeMutation,
      compileAndStartAction,
      handleStop,
      handlePause,
      handleResume,
      handleReset,
      simulationTimeout,
      setSimulationTimeout,
      pendingExternalStart,
    },
    serial: {
      baudRate,
      renderedSerialOutput,
      serialOutput,
      handleSerialSend,
      handleClearSerialOutput,
      showSerialMonitor,
      showSerialPlotter,
      serialViewMode,
      cycleSerialViewMode,
      autoScrollEnabled,
      setAutoScrollEnabled,
      serialInputValue,
      setSerialInputValue,
      handleSerialInputSend,
      txActivity,
      rxActivity,
    },
    pins: {
      batchStats,
      handlePinToggle,
      analogPinsUsed: boardAnalogPins,
      handleAnalogChange,
      pinMonitorVisible,
      pinStates,
    },
    files: {
      handleTabAdd,
      activeTabId,
      tabs,
      handleTabRename,
      onRenameFile: openRenameFile,
      formatCode,
      onLoadFiles: openLoadFiles,
      onNewSketch: openNewSketch,
      downloadAllFiles: downloadAllFilesWithNotice,
      replacePrompt,
      answerReplace,
      openLibraries: librariesDialog.openDialog,
      undo,
      redo,
      cut,
      copy,
      paste,
      selectAll,
      goToLine,
      find,
    },
    connection: {
      backendReachable,
      capabilities,
      isConnected,
      wsConnectionState,
      wsHasEverConnected,
      telemetryData,
      workerIndex,
      workerTotal,
      serverStatus,
      browserRun,
      engine,
    },
    layout: {
      showErrorGlitch,
      isMobile,
      isTablet,
      isDesktop,
      layoutMode,
      board,
      boards: runtimeSelection.config.boards,
      boardId,
      onBoardChange: handleBoardChange,
      isMac,
      toast,
      openSettings,
      debugMode,
      mobilePanel,
      setMobilePanel,
      headerHeight,
      overlayZ,
      codeSlot,
      compileSlot,
      serialSlot,
      outputPanelRef,
      compilationPanelSize,
      outputPanelMinPercent,
      outputPanelManuallyResizedRef,
    },
    tutor: {
      code,
      sketch: tutorSketch,
    },
  };

  return state;
}

export type ArduinoSimulatorPageState = ReturnType<typeof useArduinoSimulatorPage>;
