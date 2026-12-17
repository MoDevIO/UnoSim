import clsx from "clsx";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import type { ResizablePanelHandle } from "@/types/resizable-panel";
import { AppHeader } from "@/components/features/app-header";
import { PinMonitorView } from "@/components/simulator/pin-monitor-view";
import { SimCockpit } from "@/components/features/sim-cockpit";
import SimulatorOutputContainer from "@/components/simulator/sub-components/simulator-output-container";
import { MobileLayout } from "@/components/features/mobile-layout";
import type { MobilePanel } from "@/types/mobile-panel";
import { Button } from "@/components/ui/button";
import {
  WorkspaceCodeColumn,
  TutorWorkspacePlaceholder,
} from "@/components/simulator/experimental-workspace";
import { useExperimentalWorkspaceLayout } from "@/hooks/use-experimental-workspace-layout";
import type { TutorPanelState } from "@/hooks/use-tutor";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import {
  ANIMATION_KEYFRAMES,
  CSS_CLASSES,
} from "@/components/simulator/arduino-simulator-page.styles";
import type { ArduinoSimulatorPageState } from "@/components/simulator/use-arduino-simulator-page";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";
import { ReplaceFolderDialog } from "@/components/features/replace-folder-dialog";

// The experimental desktop workspace and its view buttons are only shown with the setting on; the page loads them then.
const ExperimentalWorkspace = lazy(() =>
  import("@/components/simulator/experimental-workspace-desktop").then((module) => ({ default: module.ExperimentalWorkspace })),
);
const WorkspaceVisibilityControls = lazy(() =>
  import("@/components/simulator/experimental-workspace-desktop").then((module) => ({ default: module.WorkspaceVisibilityControls })),
);

/** Stands where the three view buttons will be, in their size, so the header does not move when they load. */
function WorkspaceVisibilityControlsPlaceholder() {
  return (
    <div className="flex items-center gap-1" data-testid="experimental-workspace-controls-loading" aria-hidden="true">
      {[0, 1, 2].map((index) => (
        <Button key={index} type="button" variant="ghost" size="icon" disabled tabIndex={-1} />
      ))}
    </div>
  );
}

// The Tutor is an optional panel: its hook and schemas load after the first render.
const TutorStateHost = lazy(() =>
  import("@/components/simulator/tutor-state-host").then((module) => ({ default: module.TutorStateHost })),
);

function getMobilePanelState(
  isMobile: boolean,
  isTablet: boolean,
  mobilePanel: MobilePanel,
  showTutor: boolean,
) {
  return {
    mobileCompileActive: isMobile && mobilePanel === "compile",
    mobileSerialActive: isMobile && mobilePanel === "serial",
    mobileBoardActive: isMobile && mobilePanel === "board",
    mobileTutorActive: (isMobile || isTablet) && showTutor && mobilePanel === "tutor",
  };
}

interface LegacyWorkspaceLayoutProps {
  readonly isTablet: boolean;
  readonly isMobile: boolean;
  readonly mobileTutorActive: boolean;
  readonly mobileCompileActive: boolean;
  readonly mobileSerialActive: boolean;
  readonly mobileBoardActive: boolean;
  readonly mobileSecondaryStyle?: React.CSSProperties;
  readonly codeSlot: React.ReactNode;
  readonly compileSlot: React.ReactNode;
  readonly outputPanelRef: React.Ref<ResizablePanelHandle>;
  readonly compilationPanelSize: number;
  readonly outputPanelMinPercent: number;
  readonly outputPanelManuallyResizedRef: React.RefObject<boolean>;
  readonly showCompilationOutput: boolean;
  readonly serialSlot: React.ReactNode;
  readonly boardSlot: React.ReactNode;
  readonly mainOutputPanelRef: React.Ref<ResizablePanelHandle>;
}

function LegacyWorkspaceLayout({
  isTablet,
  isMobile,
  mobileTutorActive,
  mobileCompileActive,
  mobileSerialActive,
  mobileBoardActive,
  mobileSecondaryStyle,
  codeSlot,
  compileSlot,
  outputPanelRef,
  compilationPanelSize,
  outputPanelMinPercent,
  outputPanelManuallyResizedRef,
  showCompilationOutput,
  serialSlot,
  boardSlot,
  mainOutputPanelRef,
}: LegacyWorkspaceLayoutProps) {
  return (
    <ResizablePanelGroup
      direction="horizontal"
      className="h-full workspace-main-layout"
      id="main-layout"
    >
      <ResizablePanel
        defaultSize={isTablet ? 65 : 50}
        minSize={isTablet ? 40 : 20}
        id="code-panel"
        className={clsx("workspace-code-panel", {
          "workspace-mobile-hidden-panel": isMobile && mobileTutorActive,
        })}
      >
        <WorkspaceCodeColumn
          codeSlot={codeSlot}
          compileSlot={compileSlot}
          outputPanelRef={outputPanelRef}
          compilationPanelSize={compilationPanelSize}
          outputPanelMinPercent={outputPanelMinPercent}
          outputPanelManuallyResizedRef={outputPanelManuallyResizedRef}
          groupId="code-layout"
          editorPanelId="editor-panel"
          outputPanelId="output-under-editor"
          outputResizerTestId="vertical-resizer-output"
          compilePanelClassName={clsx("workspace-compile-panel", {
            hidden: !showCompilationOutput && !isMobile,
            "workspace-mobile-overlay-panel": mobileCompileActive,
            "workspace-mobile-hidden-panel": isMobile && !mobileCompileActive,
          })}
          compilePanelStyle={mobileCompileActive ? mobileSecondaryStyle : undefined}
        />
      </ResizablePanel>

      <ResizableHandle
        withHandle
        data-testid="horizontal-resizer"
        className="workspace-main-horizontal-handle"
      />

      <SimulatorOutputContainer
        serialSlot={serialSlot}
        boardSlot={boardSlot}
        defaultSize={isTablet ? 35 : 50}
        minSize={isTablet ? 32 : 20}
        panelRef={mainOutputPanelRef}
        className={clsx("workspace-output-panel", {
          "workspace-mobile-overlay-panel": mobileSerialActive || mobileBoardActive,
          "workspace-mobile-hidden-panel": isMobile && !mobileSerialActive && !mobileBoardActive,
        })}
        style={mobileSerialActive || mobileBoardActive ? mobileSecondaryStyle : undefined}
        serialPanelClassName={clsx("workspace-serial-panel", {
          "workspace-mobile-full-panel": mobileSerialActive,
          "workspace-mobile-hidden-panel": isMobile && !mobileSerialActive,
        })}
        boardPanelClassName={clsx("workspace-board-panel", {
          "workspace-mobile-full-panel": mobileBoardActive,
          "workspace-mobile-hidden-panel": isMobile && !mobileBoardActive,
        })}
      />
    </ResizablePanelGroup>
  );
}

export function ArduinoSimulatorPageLayout(
  props: Readonly<ArduinoSimulatorPageState>,
) {
  const { compile, simulation, pins, files, connection, layout } = props;
  const {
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
  } = compile;
  const { baudRate, txActivity, rxActivity } = props.serial;
  const {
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
  } = simulation;
  const {
    handlePinToggle,
    analogPinsUsed,
    handleAnalogChange,
    pinMonitorVisible,
    pinStates,
  } = pins;
  const {
    handleTabAdd,
    onRenameFile,
    formatCode,
    onLoadFiles,
    onNewSketch,
    downloadAllFiles,
    replacePrompt,
    answerReplace,
    openLibraries,
    undo,
    redo,
    cut,
    copy,
    paste,
    selectAll,
    goToLine,
    find,
  } = files;
  const {
    backendReachable,
    isConnected,
    wsConnectionState,
    wsHasEverConnected,
    workerIndex,
    workerTotal,
    browserRun,
    engine,
  } = connection;
  const {
    showErrorGlitch,
    isMobile,
    isTablet,
    isDesktop,
    layoutMode,
    board,
    boards,
    boardId,
    onBoardChange,
    isMac,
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
  } = layout;

  const experimentalWorkspace = useExperimentalWorkspaceLayout();
  const { capabilities } = connection;
  const [tutorPanel, setTutorPanel] = useState<TutorPanelState | undefined>();
  const showExperimentalDesktopWorkspace = experimentalWorkspace.enabled && isDesktop;
  const { mobileCompileActive, mobileSerialActive, mobileBoardActive, mobileTutorActive } = getMobilePanelState(
    isMobile,
    isTablet,
    mobilePanel,
    experimentalWorkspace.enabled && !isDesktop,
  );
  const mainOutputPanelRef = useRef<ResizablePanelHandle | null>(null);
  const previousLayoutModeRef = useRef(layoutMode);

  useEffect(() => {
    if (layoutMode === "tablet" && previousLayoutModeRef.current !== "tablet") {
      mainOutputPanelRef.current?.resize?.(35);
    }
    previousLayoutModeRef.current = layoutMode;
  }, [layoutMode]);
  const mobileSecondaryStyle = isMobile
    ? {
        top: `${headerHeight}px`,
        height: `calc(100vh - ${headerHeight}px)`,
        zIndex: Math.max(overlayZ - 1, 1),
      }
    : undefined;
  const compactSecondaryStyle = isMobile || isTablet
    ? {
        top: `${headerHeight}px`,
        height: `calc(100vh - ${headerHeight}px)`,
        zIndex: Math.max(overlayZ - 1, 1),
      }
    : undefined;
  const boardSlot = (
    <PinMonitorView
      pinMonitorVisible={pinMonitorVisible}
      pinStates={pinStates}
      simulationStatus={simulationStatus}
      txActivity={txActivity}
      rxActivity={rxActivity}
      onReset={handleReset}
      onPinToggle={handlePinToggle}
      analogPins={analogPinsUsed}
      onAnalogChange={handleAnalogChange}
      capabilities={capabilities}
      isMobile={isMobile}
      boardId={boardId}
    />
  );
  const experimentalCodeColumn = (
    <WorkspaceCodeColumn
      codeSlot={codeSlot}
      compileSlot={compileSlot}
      outputPanelRef={outputPanelRef}
      compilationPanelSize={compilationPanelSize}
      outputPanelMinPercent={outputPanelMinPercent}
      outputPanelManuallyResizedRef={outputPanelManuallyResizedRef}
      groupId="experimental-code-layout"
      editorPanelId="experimental-editor-panel"
      outputPanelId="experimental-output-under-editor"
      outputResizerTestId="experimental-vertical-resizer-output"
      compilePanelClassName={clsx("workspace-compile-panel", {
        hidden: !showCompilationOutput,
      })}
    />
  );
  const experimentalSimulationColumn = (
    <SimulatorOutputContainer
      serialSlot={serialSlot}
      boardSlot={boardSlot}
      defaultSize={100}
      minSize={20}
      serialPanelClassName="workspace-serial-panel"
      boardPanelClassName="workspace-board-panel"
      embedded
    />
  );
  return (
    <div
      className={`${CSS_CLASSES.MAIN_CONTAINER} ${showErrorGlitch ? "overflow-hidden" : ""}`}
    >
      <PanelErrorBoundary name="Tutor" fallback={null}>
        <Suspense fallback={null}>
          <TutorStateHost capabilities={capabilities} onChange={setTutorPanel} />
        </Suspense>
      </PanelErrorBoundary>
      {/* Global Styles for Animations */}
      <style>{ANIMATION_KEYFRAMES}</style>

      {/* Glitch overlay when compilation fails */}
      {showErrorGlitch && (
        <div className={`${CSS_CLASSES.OVERLAY_ROOT} ${CSS_CLASSES.OVERLAY_Z_HIGH}`}>
          {/* Single red border flash */}
          <div className={CSS_CLASSES.INNER_FLEX}>
            <div className={CSS_CLASSES.INNER_ABS}>
              <div className={CSS_CLASSES.BORDER_CONTAINER}>
                <div className={CSS_CLASSES.GLITCH_BORDER} />
              </div>
            </div>
          </div>
        </div>
      )}
      {/* Blue breathing border when backend is unreachable */}
      {!backendReachable && (
        <div className={`${CSS_CLASSES.OVERLAY_ROOT} ${CSS_CLASSES.OVERLAY_Z_MEDIUM}`}>
          <div className={CSS_CLASSES.INNER_ABS}>
            <div className={CSS_CLASSES.BORDER_CONTAINER}>
              <div className={CSS_CLASSES.UNREACHABLE_BORDER} />
            </div>
          </div>
        </div>
      )}
      {/* Header/Toolbar */}
      <AppHeader
        isMobile={isMobile}
        simulationStatus={simulationStatus}
        compilationStatus={compilationStatus}
        dockerGccPhase={dockerGccPhase}
        hasFirstOutput={hasFirstOutput}
        pendingExternalStart={pendingExternalStart}
        simulateDisabled={simulateDisabled}
        capabilities={capabilities}
        isCompiling={compileMutation.isPending}
        isStarting={startMutation.isPending}
        isStopping={stopMutation.isPending}
        isPausing={pauseMutation.isPending}
        isResuming={resumeMutation.isPending}
        onSimulate={compileAndStartAction}
        onStop={handleStop}
        onPause={handlePause}
        onResume={handleResume}
        board={board}
        boards={boards}
        boardId={boardId}
        onBoardChange={onBoardChange}
        baudRate={baudRate}
        simulationTimeout={simulationTimeout}
        onTimeoutChange={setSimulationTimeout}
        isMac={isMac}
        onNewSketch={onNewSketch}
        onFileAdd={handleTabAdd}
        onFileRename={onRenameFile}
        onFormatCode={formatCode}
        onLoadFiles={onLoadFiles}
        onDownloadAllFiles={downloadAllFiles}
        onOpenLibraries={openLibraries}
        onSettings={openSettings}
        onUndo={undo}
        onRedo={redo}
        onCut={cut}
        onCopy={copy}
        onPaste={paste}
        onSelectAll={selectAll}
        onGoToLine={goToLine}
        onFind={find}
        onCompile={() => {
          if (!compileMutation.isPending) handleCompile();
        }}
        onCompileAndStart={handleCompileAndStart}
        onOutputPanelToggle={() => {
          setShowCompilationOutput(!showCompilationOutput);
          setParserPanelDismissed(false);
          outputPanelManuallyResizedRef.current = false;
        }}
        showCompilationOutput={showCompilationOutput}
        workspaceControls={
          showExperimentalDesktopWorkspace ? (
            <Suspense fallback={<WorkspaceVisibilityControlsPlaceholder />}>
              <WorkspaceVisibilityControls
                visibility={experimentalWorkspace.visibility}
                onColumnToggle={(column) =>
                  experimentalWorkspace.setColumnVisible(
                    column,
                    !experimentalWorkspace.visibility[column],
                  )
                }
              />
            </Suspense>
          ) : undefined
        }
        rightSlot={
          <SimCockpit
            workerIndex={workerIndex}
            workerTotal={workerTotal}
            browserRun={browserRun}
            engine={engine}
            simulationStatus={simulationStatus}
            compilationStatus={compilationStatus}
            backendReachable={backendReachable}
            isConnected={isConnected}
            wsConnectionState={wsConnectionState}
            wsHasEverConnected={wsHasEverConnected}
            baudRate={baudRate}
            debugMode={debugMode}
            pendingExternalStart={pendingExternalStart}
          />
        }
      />
      {/* Main Content Area */}
      <div className="flex-1 overflow-hidden relative z-0 workspace-layout" data-layout-mode={layoutMode}>
        {showExperimentalDesktopWorkspace ? (
          <Suspense fallback={<div className="h-full w-full" data-testid="experimental-workspace-loading" />}>
            <ExperimentalWorkspace
              visibleColumns={experimentalWorkspace.visibleColumns}
              sizes={experimentalWorkspace.sizes}
              setColumnVisible={experimentalWorkspace.setColumnVisible}
              restoreDefaultLayout={experimentalWorkspace.restoreDefaultLayout}
              setSizes={experimentalWorkspace.setSizes}
              codeColumn={experimentalCodeColumn}
              simulationColumn={experimentalSimulationColumn}
              tutorColumn={<TutorWorkspacePlaceholder code={props.tutor.code} sketch={props.tutor.sketch} tutor={tutorPanel} debugMode={debugMode} />}
            />
          </Suspense>
        ) : (
          <LegacyWorkspaceLayout
            isTablet={isTablet}
            isMobile={isMobile}
            mobileTutorActive={mobileTutorActive}
            mobileCompileActive={mobileCompileActive}
            mobileSerialActive={mobileSerialActive}
            mobileBoardActive={mobileBoardActive}
            mobileSecondaryStyle={mobileSecondaryStyle}
            codeSlot={codeSlot}
            compileSlot={compileSlot}
            outputPanelRef={outputPanelRef}
            compilationPanelSize={compilationPanelSize}
            outputPanelMinPercent={outputPanelMinPercent}
            outputPanelManuallyResizedRef={outputPanelManuallyResizedRef}
            showCompilationOutput={showCompilationOutput}
            serialSlot={serialSlot}
            boardSlot={boardSlot}
            mainOutputPanelRef={mainOutputPanelRef}
          />
        )}
        {mobileTutorActive && (
          <TutorWorkspacePlaceholder
            className="workspace-mobile-overlay-panel"
            style={compactSecondaryStyle}
            code={props.tutor.code}
            tutor={tutorPanel}
            debugMode={debugMode}
          />
        )}
        <MobileLayout
          isMobile={isMobile}
          isTablet={isTablet}
          showTutor={experimentalWorkspace.enabled && !isDesktop}
          mobilePanel={mobilePanel}
          setMobilePanel={setMobilePanel}
          overlayZ={overlayZ}
        />
      </div>
      <ReplaceFolderDialog prompt={replacePrompt} onAnswer={answerReplace} />
    </div>
  );
}
