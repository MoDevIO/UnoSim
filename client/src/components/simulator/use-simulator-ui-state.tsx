import type { DebugMessage, DebugProtocol, DebugSender } from "@/types/debug-message";
import { clearTutorReview } from "@/lib/tutor-diagnostics";
import React, { lazy, useMemo, Suspense, useCallback } from "react";

import { SketchTabs } from "@/components/features/sketch-tabs";
import { ExamplesMenu } from "@/components/features/examples-menu";
import { OutputPanel } from "@/components/features/output-panel";
import { useSimulatorOutputPanel } from "@/hooks/use-simulator-output-panel";
import { SerialMonitorView, type SerialViewMode } from "@/components/simulator/serial-monitor-view";
import type { TelemetryMetrics } from "@/hooks/use-telemetry-store";
import type { ToastFn } from "@/hooks/use-toast";
import type { ParserMessage, IOPinRecord, OutputLine } from "@shared/schema";
import type { OutputTab } from "@/types/compilation.types";
import type { SourceNavigationTarget } from "@/types/source-navigation";
import type { ServerCapabilities } from "@/lib/server-capabilities";
const CodeEditor = lazy(() =>
  import("@/components/features/code-editor").then((m) => ({
    default: m.CodeEditor,
  }))
);

import type { BoardId } from "@shared/boards";
import type { LibraryRequirement } from "@shared/libraries";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";

interface UseSimulatorUIStateParams {
  boardId?: BoardId;
  code: string;
  setCode: (code: string) => void;
  tabs: Array<{ id: string; name: string; path?: string; content: string }>;
  activeTabId: string | null;
  handleTabClick: (tabId: string) => void;
  handleTabAdd: () => void;
  handleTabClose: (tabId: string) => void;
  handleTabRename: (tabId: string, newName: string) => void;
  loadFilesTriggerRef: React.RefObject<(() => void) | null>;
  renameTriggerRef: React.RefObject<(() => void) | null>;
  newSketchTriggerRef: React.RefObject<(() => void) | null>;
  handleFilesLoaded: (files: Array<{ name: string; path?: string; content: string }>, replaceAll: boolean) => void;
  handleLoadExample: (files: Array<{ name: string; path?: string; content: string }>, title: string) => void;
  downloadAllFiles: () => void;
  /** The library selection of a loaded example (SSOT Libraries §8.2). */
  onExampleLibraries?: (libraries: LibraryRequirement[]) => void;
  onBeginExampleLoad?: () => () => boolean;
  /** "Libraries (n)" of the tab options menu, the include hints and the dialog of the project libraries. */
  librariesCount?: number;
  onOpenLibraries?: () => void;
  libraryHints?: React.ReactNode;
  librariesDialog?: React.ReactNode;
  /** The tab bar's "Activity diagram" button and its dialog. */
  onShowActivityDiagram?: () => void;
  activityDiagramDisabled?: boolean;
  activityDiagramDialog?: React.ReactNode;
  formatCode: () => void;
  editorRef: React.RefObject<{
    getValue: () => string;
    insertSuggestionSmartly?: (suggestion: string, line?: number) => void;
  } | null>;
  capabilities: ServerCapabilities;

  parserMessages: ParserMessage[];
  activeOutputTab: OutputTab;
  showCompilationOutput: boolean;
  parserPanelDismissed: boolean;
  setShowCompilationOutput: React.Dispatch<React.SetStateAction<boolean>>;
  setActiveOutputTab: (tab: OutputTab) => void;
  setParserPanelDismissed: (value: boolean) => void;
  ioRegistry: IOPinRecord[];
  cliOutput: string;
  hasCompilationErrors: boolean;
  lastCompilationResult: string | null;
  handleClearCompilationOutput: () => void;
  handleInsertSuggestion: (suggestion: string, line?: number) => void;
  onPanelClose?: () => void;
  isModified: boolean;
  /** Only the untouched start sketch is open: opening a sketch replaces it without asking. */
  hasOnlyDefaultSketch?: boolean;
  toast: ToastFn;
  onNavigateToSource?: (target: SourceNavigationTarget) => void;

  renderedSerialOutput: OutputLine[];
  serialOutput: OutputLine[];
  isConnected: boolean;
  simulationStatus: "idle" | "running" | "compiling" | "queued" | "paused";
  handleSerialSend: (message: string) => void;
  handleClearSerialOutput: () => void;
  showSerialMonitor: boolean;
  showSerialPlotter: boolean;
  serialViewMode: SerialViewMode;
  cycleSerialViewMode: () => void;
  autoScrollEnabled: boolean;
  setAutoScrollEnabled: (enabled: boolean) => void;
  serialInputValue: string;
  setSerialInputValue: (value: string) => void;
  /** The port the monitor shows and the number of ports the board has (the selector appears above 1). */
  serialPort?: number;
  setSerialPort?: (port: number) => void;
  serialPortCount?: number;
  handleSerialInputSend: (lineEnding?: string) => void;
  baudRate: number;
  telemetryData: { last: TelemetryMetrics | null } | null;

  // Debug Console state/controls
  debugMode: boolean;
  setDebugMode: (value: boolean) => void;
  debugMessages: DebugMessage[];
  setDebugMessages: React.Dispatch<React.SetStateAction<DebugMessage[]>>;
  debugDroppedCount?: number;
  debugMessageFilter: string;
  setDebugMessageFilter: (value: string) => void;
  debugViewMode: "table" | "tiles";
  setDebugViewMode: (mode: "table" | "tiles") => void;
  debugMessagesContainerRef: React.RefObject<HTMLDivElement | null>;
  addDebugMessage: (
    sender: DebugSender,
    type: string,
    content: string,
    protocol?: DebugProtocol,
  ) => void;
}

const LoadingPlaceholder = () => (
  <div className="w-full h-full flex items-center justify-center bg-muted text-muted-foreground">
    <span className="text-ui-sm">Loading chart...</span>
  </div>
);

export function useSimulatorUIState({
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
  downloadAllFiles,
  onExampleLibraries,
  onBeginExampleLoad,
  librariesCount,
  onOpenLibraries,
  libraryHints,
  librariesDialog,
  onShowActivityDiagram,
  activityDiagramDisabled,
  activityDiagramDialog,
  formatCode,
  editorRef,
  capabilities,
  activeOutputTab,
  showCompilationOutput,
  parserPanelDismissed,
  setShowCompilationOutput,
  setActiveOutputTab,
  setParserPanelDismissed,
  parserMessages,
  ioRegistry,
  cliOutput,
  hasCompilationErrors,
  lastCompilationResult,
  handleClearCompilationOutput,
  handleInsertSuggestion,
  onPanelClose,
  renderedSerialOutput,
  serialOutput,
  isModified,
  hasOnlyDefaultSketch = false,
  toast,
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
  serialPort = 0,
  setSerialPort,
  serialPortCount = 1,
  handleSerialInputSend,
  baudRate,
  telemetryData,
  debugMode,
  setDebugMode,
  debugMessages,
  debugDroppedCount = 0,
  setDebugMessages,
  debugMessageFilter,
  setDebugMessageFilter,
  debugViewMode,
  setDebugViewMode,
  debugMessagesContainerRef,
  addDebugMessage,
  onNavigateToSource,
}: UseSimulatorUIStateParams) {

  const {
    outputPanelRef,
    outputTabsHeaderRef,
    compilationPanelSize,
    setCompilationPanelSize,
    outputPanelMinPercent,
    outputPanelManuallyResizedRef,
    openOutputPanel,
    handleOutputTabChange,
    handleOutputCloseOrMinimize,
    handleParserMessagesClear,
    handleParserGoToLine,
    handleRegistryClear,
  } = useSimulatorOutputPanel({
    hasCompilationErrors,
    cliOutput,
    parserMessages,
    lastCompilationResult,
    parserMessagesContainerRef: debugMessagesContainerRef,
    showCompilationOutput,
    setShowCompilationOutput,
    setParserPanelDismissed,
    setActiveOutputTab,
    code,
    onNavigateToSource,
  });

  const codeSlot = useMemo(
    () => (
      <>
        <SketchTabs
          tabs={tabs}
          activeTabId={activeTabId}
          modifiedTabId={null}
          onTabClick={handleTabClick}
          onTabClose={handleTabClose}
          onTabRename={handleTabRename}
          onTabAdd={handleTabAdd}
          onFilesLoaded={handleFilesLoaded}
          onFormatCode={formatCode}
          onDownloadAllFiles={downloadAllFiles}
          loadFilesTriggerRef={loadFilesTriggerRef}
          renameTriggerRef={renameTriggerRef}
          newSketchTriggerRef={newSketchTriggerRef}
          confirmReplace={!hasOnlyDefaultSketch}
          examplesMenu={
            <ExamplesMenu
              onLoadExample={handleLoadExample}
              {...(onExampleLibraries ? { onExampleLibraries } : {})}
              {...(onBeginExampleLoad ? { onBeginExampleLoad } : {})}
              capabilities={capabilities}
            />
          }
          {...(onOpenLibraries ? { onOpenLibraries, librariesCount } : {})}
          {...(onShowActivityDiagram ? { onShowActivityDiagram, activityDiagramDisabled: activityDiagramDisabled === true } : {})}
        />
        {libraryHints}
        {librariesDialog}
        {activityDiagramDialog}
        <div className="flex-1 min-h-0 w-full">
          <PanelErrorBoundary name="Code editor">
            <Suspense fallback={<LoadingPlaceholder />}>
              <CodeEditor value={code} onChange={setCode} editorRef={editorRef} />
            </Suspense>
          </PanelErrorBoundary>
        </div>
      </>
    ),
    [
      tabs,
      activeTabId,
      handleTabClick,
      handleTabClose,
      handleTabRename,
      handleTabAdd,
      handleFilesLoaded,
      formatCode,
      handleLoadExample,
      onExampleLibraries,
      onBeginExampleLoad,
      librariesCount,
      onOpenLibraries,
      libraryHints,
      librariesDialog,
      onShowActivityDiagram,
      activityDiagramDisabled,
      activityDiagramDialog,
      capabilities,
      code,
      setCode,
      editorRef,
      downloadAllFiles,
      loadFilesTriggerRef,
      renameTriggerRef,
      newSketchTriggerRef,
      hasOnlyDefaultSketch,
    ],
  );

  const handleCopyDebugMessages = useCallback((providedText?: string, providedCount?: number) => {
    const filtered = debugMessages.filter((message) => !debugMessageFilter || message.type.toLowerCase() === debugMessageFilter);
    const text = providedText ?? filtered.map((message) => `[${message.timestamp.toLocaleTimeString()}] ${message.sender.toUpperCase()} (${message.type}): ${message.content}`).join("\n");
    if (text) {
      navigator.clipboard.writeText(text).catch(() => {});
      toast({ title: "Copied to clipboard", description: `${providedCount ?? filtered.length} messages` });
    }
  }, [debugMessages, debugMessageFilter, toast]);

  // Manual clearing removes technical messages and every Tutor review run (LearningQuestions 12.7).
  const handleClearDebugMessages = useCallback(() => {
    setDebugMessages([]);
    clearTutorReview();
  }, [setDebugMessages]);

  const isSuccessState = lastCompilationResult === "success" && !hasCompilationErrors;

  const compileSlot = useMemo(
    () => (
      <OutputPanel
        boardId={boardId}
        activeOutputTab={activeOutputTab}
        isSuccessState={isSuccessState}
        isModified={isModified}
        debugMode={debugMode}
        debugViewMode={debugViewMode}
        debugMessageFilter={debugMessageFilter}
        cliOutput={cliOutput}
        parserMessages={parserMessages}
        ioRegistry={ioRegistry}
        debugMessages={debugMessages}
        debugDroppedCount={debugDroppedCount}
        lastCompilationResult={lastCompilationResult}
        hasCompilationErrors={hasCompilationErrors}
        outputTabsHeaderRef={outputTabsHeaderRef}
        parserMessagesContainerRef={debugMessagesContainerRef}
        debugMessagesContainerRef={debugMessagesContainerRef}
        onTabChange={handleOutputTabChange}
        openOutputPanel={openOutputPanel}
        onClose={() => {
          handleOutputCloseOrMinimize();
          onPanelClose?.();
        }}
        onClearCompilationOutput={handleClearCompilationOutput}
        onParserMessagesClear={handleParserMessagesClear}
        onParserGoToLine={handleParserGoToLine}
        onInsertSuggestion={handleInsertSuggestion}
        onRegistryClear={handleRegistryClear}
        setDebugMessageFilter={setDebugMessageFilter}
        setDebugViewMode={setDebugViewMode}
        onCopyDebugMessages={handleCopyDebugMessages}
        onClearDebugMessages={handleClearDebugMessages}
      />
    ),
    [
      boardId,
      activeOutputTab,
      isSuccessState,
      isModified,
      debugMode,
      debugViewMode,
      debugMessageFilter,
      cliOutput,
      parserMessages,
      ioRegistry,
      debugMessages,
      debugDroppedCount,
      lastCompilationResult,
      hasCompilationErrors,
      outputTabsHeaderRef,
      debugMessagesContainerRef,
      handleOutputTabChange,
      openOutputPanel,
      handleOutputCloseOrMinimize,
      onPanelClose,
      handleClearCompilationOutput,
      handleParserMessagesClear,
      handleParserGoToLine,
      handleInsertSuggestion,
      handleRegistryClear,
      setDebugMessageFilter,
      setDebugViewMode,
      handleCopyDebugMessages,
      handleClearDebugMessages,
    ],
  );

  const serialSlot = useMemo(
    () => (
      <div className="h-full min-h-0">
        <SerialMonitorView
          renderedSerialOutput={renderedSerialOutput}
          serialOutput={serialOutput}
          isConnected={isConnected}
          capabilities={capabilities}
          simulationStatus={simulationStatus === "running" || simulationStatus === "paused" ? simulationStatus : "idle"}
          handleSerialSend={handleSerialSend}
          handleClearSerialOutput={handleClearSerialOutput}
          showSerialMonitor={showSerialMonitor}
          showSerialPlotter={showSerialPlotter}
          serialViewMode={serialViewMode}
          cycleSerialViewMode={cycleSerialViewMode}
          autoScrollEnabled={autoScrollEnabled}
          setAutoScrollEnabled={setAutoScrollEnabled}
          serialInputValue={serialInputValue}
          setSerialInputValue={setSerialInputValue}
          serialPort={serialPort}
          {...(setSerialPort ? { setSerialPort } : {})}
          serialPortCount={serialPortCount}
          handleSerialInputSend={handleSerialInputSend}
          debugMode={debugMode}
          telemetryData={telemetryData}
          baudRate={baudRate}
        />
      </div>
    ),
    [
      renderedSerialOutput,
      serialOutput,
      isConnected,
      capabilities,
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
      serialPort,
      setSerialPort,
      serialPortCount,
      handleSerialInputSend,
      debugMode,
      telemetryData,
      baudRate,
    ],
  );

  return {
    activeOutputTab,
    showCompilationOutput,
    parserPanelDismissed,
    setShowCompilationOutput,
    setActiveOutputTab,
    setParserPanelDismissed,
    outputPanelRef,
    outputTabsHeaderRef,
    compilationPanelSize,
    setCompilationPanelSize,
    outputPanelMinPercent,
    outputPanelManuallyResizedRef,
    openOutputPanel,
    handleOutputTabChange,
    handleOutputCloseOrMinimize,
    handleParserMessagesClear,
    handleParserGoToLine,
    handleRegistryClear,
    codeSlot,
    compileSlot,
    serialSlot,
    debugMode,
    setDebugMode,
    debugMessages,
    setDebugMessages,
    debugMessageFilter,
    setDebugMessageFilter,
    debugViewMode,
    setDebugViewMode,
    debugMessagesContainerRef,
    addDebugMessage,
  };
}
