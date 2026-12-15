import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, renderHook } from "@testing-library/react";
import { useExternalApi } from "@/hooks/use-external-api";
import { useArduinoSimulatorPage } from "@/components/simulator/use-arduino-simulator-page";

const noop = vi.fn();
const saveProject = vi.hoisted(() => vi.fn());
const selectedLibraries = vi.hoisted(() => ({ list: [] as Array<{ name: string; version: string }> }));

vi.mock("@/hooks/use-project-libraries", async (importOriginal) => {
  const original = await importOriginal<typeof import("@/hooks/use-project-libraries")>();
  return {
    ...original,
    useProjectLibraries: (...args: Parameters<typeof original.useProjectLibraries>) => ({
      ...original.useProjectLibraries(...args),
      libraries: selectedLibraries.list as never,
    }),
  };
});

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({}),
  useQuery: () => ({ data: undefined }),
}));

vi.mock("@/hooks/use-compile-and-run", () => ({
  useCompileAndRun: () => ({
    compilationStatus: "ready",
    setCompilationStatus: noop,
    setArduinoCliStatus: noop,
    hasCompilationErrors: false,
    setHasCompilationErrors: noop,
    lastCompilationResult: null,
    setLastCompilationResult: noop,
    cliOutput: "",
    setCliOutput: noop,
    compilerErrors: [],
    setCompilerErrors: noop,
    compileMutation: { isPending: false },
    handleCompile: noop,
    handleCompileAndStart: noop,
    handleClearCompilationOutput: noop,
    clearOutputs: noop,
    dockerGccPhase: "idle",
    setDockerGccPhase: noop,
    simulationStatus: "stopped",
    run: { report: () => "apply", acceptsEvent: () => true, end: noop, waitForConnection: noop, connectionLost: noop, stop: noop },
    commands: { sendSerial: noop, setPin: noop, setAnalog: noop },
    hasCompiledOnce: false,
    setHasCompiledOnce: noop,
    simulationTimeout: 0,
    setSimulationTimeout: noop,
    startMutation: { isPending: false },
    stopMutation: { isPending: false },
    pauseMutation: { isPending: false },
    resumeMutation: { isPending: false },
    handleStart: noop,
    handleStop: noop,
    handlePause: noop,
    handleResume: noop,
    handleReset: noop,
    startSimulation: noop,
    startSimulationRef: { current: null },
    suppressAutoStopOnce: noop,
  }),
}));

const useWebSocketMock = vi.hoisted(() =>
  vi.fn((_options?: { receiveMessages?: boolean }) => ({
    isConnected: false,
    connectionState: "disconnected" as const,
    hasEverConnected: false,
    lastMessage: null,
    messageQueue: [],
    sendMessage: vi.fn(),
    sendMessageImmediate: vi.fn(),
  })),
);

vi.mock("@/hooks/use-websocket", () => ({
  useWebSocket: useWebSocketMock,
}));

vi.mock("@/hooks/use-simulator-actions", () => ({
  useSimulatorActions: () => ({
    handleStart: noop,
    handleStop: noop,
    handlePause: noop,
    handleResume: noop,
    handleCompileAndStart: noop,
  }),
}));

vi.mock("@/hooks/use-pin-state", () => ({
  usePinState: () => ({
    analogPinsUsed: [],
    setAnalogPinsUsed: noop,
    setDetectedPinModes: noop,
    pendingPinConflicts: [],
    setPendingPinConflicts: noop,
    pinMonitorVisible: false,
    resetPinUI: noop,
    pinToNumber: () => 0,
  }),
}));

vi.mock("@/hooks/use-toast", () => ({
  useToast: () => ({ toast: noop }),
}));

vi.mock("@/hooks/use-backend-health", () => ({
  useBackendHealth: () => ({
    backendReachable: true,
    showErrorGlitch: false,
    ensureBackendConnected: noop,
    isBackendUnreachableError: false,
    triggerErrorGlitch: noop,
  }),
}));

vi.mock("@/hooks/use-mobile-layout", () => ({
  useMobileLayout: () => ({
    isMobile: false,
    mobilePanel: "code",
    setMobilePanel: noop,
    headerHeight: 0,
    overlayZ: 0,
  }),
}));

vi.mock("@/hooks/use-debug-mode-store", () => ({
  useDebugMode: () => ({ setDebugMode: noop }),
}));

vi.mock("@/hooks/use-serial-io", () => ({
  useSerialIO: () => ({
    serialOutput: [],
    setSerialOutput: noop,
    serialViewMode: "messages",
    autoScrollEnabled: false,
    setAutoScrollEnabled: noop,
    serialInputValue: "",
    setSerialInputValue: noop,
    showSerialMonitor: false,
    showSerialPlotter: false,
    cycleSerialViewMode: noop,
    renderedSerialOutput: [],
    appendSerialOutput: noop,
    setBaudrate: noop,
    pauseRendering: noop,
    resumeRendering: noop,
    stopRendering: noop,
    appendRenderedText: noop,
    clearSerialOutput: noop,
    setSerialPortCount: noop,
  }),
}));

vi.mock("@/hooks/use-simulator-serial-panel", () => ({
  useSimulatorSerialPanel: () => ({
    handleSerialSend: noop,
    handleClearSerialOutput: noop,
  }),
}));

vi.mock("@/hooks/use-simulator-pin-controls", () => ({
  useSimulatorPinControls: () => ({
    handlePinToggle: noop,
    handleAnalogChange: noop,
  }),
}));

vi.mock("@/hooks/use-simulator-keyboard-shortcuts", () => ({
  useSimulatorKeyboardShortcuts: () => undefined,
}));

vi.mock("@/hooks/use-simulation-store", () => ({
  useSimulationStore: () => ({
    pinStates: [],
    setPinStates: noop,
    resetPinStates: noop,
    enqueuePinEvent: noop,
    batchStats: {},
  }),
}));

vi.mock("@/hooks/use-sketch-analysis", () => ({
  useSketchAnalysis: () => ({
    analogPins: [],
    varMap: new Map(),
    detectedPinModes: [],
    pendingPinConflicts: [],
  }),
}));

vi.mock("@/hooks/use-debug-console", () => ({
  useDebugConsole: () => ({
    debugMode: false,
    debugMessages: [],
    setDebugMessages: noop,
    debugMessageFilter: "all",
    setDebugMessageFilter: noop,
    debugViewMode: "default",
    setDebugViewMode: noop,
    debugMessagesContainerRef: { current: null },
    addDebugMessage: noop,
  }),
}));

vi.mock("@/hooks/use-editor-commands", () => ({
  useEditorCommands: () => ({
    undo: noop,
    redo: noop,
    find: noop,
    selectAll: noop,
    copy: noop,
    cut: noop,
    paste: noop,
    goToLine: noop,
    formatCode: noop,
  }),
}));

vi.mock("@/hooks/use-simulator-file-system", () => ({
  useSimulatorFileSystem: () => ({
    downloadAllFiles: (...args: unknown[]) => saveProject(...args),
    handleTabClick: noop,
    handleTabAdd: noop,
    handleTabClose: noop,
    handleTabRename: noop,
    handleFilesLoaded: noop,
    handleLoadExample: noop,
  }),
}));

vi.mock("@/components/simulator/use-simulator-ui-state", () => ({
  useSimulatorUIState: () => ({
    outputPanelRef: { current: null },
    compilationPanelSize: 0,
    outputPanelMinPercent: 20,
    outputPanelManuallyResizedRef: { current: false },
    codeSlot: <div />,
    compileSlot: <div />,
    serialSlot: <div />,
  }),
}));

vi.mock("@/hooks/use-external-api", () => ({
  useExternalApi: vi.fn(),
  emitServerStatusEvent: vi.fn(),
  emitSimulationStateEvent: vi.fn(),
}));

vi.mock("@shared/io-registry-parser", () => ({
  parseStaticIORegistryProject: () => [],
}));

describe("useArduinoSimulatorPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
  });

  it("exposes worker state and registers external API callbacks", () => {
    const { result, unmount } = renderHook(() => useArduinoSimulatorPage());

    expect(result.current.connection).not.toHaveProperty("sandboxMode");
    expect(result.current.connection.workerIndex).toBeUndefined();
    expect(result.current.connection.workerTotal).toBeUndefined();

    const externalApi = vi.mocked(useExternalApi);
    expect(externalApi).toHaveBeenCalledTimes(1);

    const params = externalApi.mock.calls[0][0];
    expect(params).toHaveProperty("allowedOrigin");
    expect(params.allowedOrigin).not.toBe("*");
    expect(params).toHaveProperty("onStartSimulation");
    expect(params).toHaveProperty("onStopSimulation");
    expect(typeof params.onSetPinState).toBe("function");
    expect(typeof params.getPinState).toBe("function");
    expect(params.getPinState(0)).toBe(0);
    // The page starts requests on mount; unmounting ends them before they update state outside act.
    unmount();
  });

  it("keeps the page root from collecting WebSocket messages", () => {
    useWebSocketMock.mockClear();
    const { unmount } = renderHook(() => useArduinoSimulatorPage());

    const receivers = useWebSocketMock.mock.calls.filter(
      ([options]) => options?.receiveMessages !== false,
    );
    // Per render exactly one call receives messages (the message handler);
    // the page's own call only sends and reads the connection state.
    const silent = useWebSocketMock.mock.calls.length - receivers.length;
    expect(silent).toBeGreaterThan(0);
    expect(receivers).toHaveLength(silent);
    // The page starts requests on mount; unmounting ends them before they update state outside act.
    unmount();
  });

  describe("Save All Files with selected libraries", () => {
    const save = async (saved: boolean) => {
      saveProject.mockResolvedValue(saved);
      selectedLibraries.list = [{ name: "AUnit", version: "1.7.1" }];
      const { result, unmount } = renderHook(() => useArduinoSimulatorPage());
      await act(async () => {
        result.current.files.downloadAllFiles();
        await vi.advanceTimersByTimeAsync(0);
      });
      unmount();
    };

    afterEach(() => {
      selectedLibraries.list = [];
    });

    it("names the libraries once the project is saved", async () => {
      await save(true);
      expect(noop).toHaveBeenCalledWith(expect.objectContaining({ title: "Source files only" }));
    });

    it("stays silent when the learner cancelled", async () => {
      await save(false);
      expect(noop).not.toHaveBeenCalledWith(expect.objectContaining({ title: "Source files only" }));
    });
  });
});
