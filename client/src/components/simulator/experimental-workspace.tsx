import React, { useEffect, useRef, useState } from "react";
import type { ResizablePanelHandle } from "@/types/resizable-panel";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { ToolbarIconButton } from "@/components/ui/toolbar-icon-button";
import { PanelHeader } from "@/components/ui/panel-header";
import { Ellipsis, GraduationCap, History, MessageCirclePlus, Settings } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { TutorPanelState, TutorSketch } from "@/hooks/use-tutor";
import type { TutorPanelActions } from "./tutor-panel-status";

// The learning step, history and settings load when the Tutor column opens; the page's start does not need them.
const TutorHistoryView = React.lazy(() => import("./tutor-dialog-parts").then((module) => ({ default: module.TutorHistoryView })));
const TutorLearningStep = React.lazy(() => import("./tutor-learning-step").then((module) => ({ default: module.TutorLearningStep })));
const TutorSettingsView = React.lazy(() => import("./tutor-settings-view").then((module) => ({ default: module.TutorSettingsView })));
import { ensureExternalExamplesCatalog } from "@/lib/external-examples";
import { startAspectFocus } from "@/hooks/use-tutor-start-aspects";
import { readTutorAspectPlanning } from "@/lib/tutor-aspect-preference";
import { getTutorQuestionVisualState } from "@/lib/tutor-visual-state";
import { useTutorCoreStrings } from "@/lib/tutor-core-strings";
import { useTutorLanguage } from "@/lib/tutor-language";
import { getStatusTextClass } from "@/lib/status-semantics";

interface WorkspaceCodeColumnProps {
  readonly codeSlot: React.ReactNode;
  readonly compileSlot: React.ReactNode;
  readonly outputPanelRef: React.Ref<ResizablePanelHandle>;
  readonly compilationPanelSize: number;
  readonly outputPanelMinPercent: number;
  readonly outputPanelManuallyResizedRef: React.RefObject<boolean>;
  readonly compilePanelClassName?: string;
  readonly compilePanelStyle?: React.CSSProperties;
  readonly groupId: string;
  readonly editorPanelId: string;
  readonly outputPanelId: string;
  readonly outputResizerTestId: string;
}

export function WorkspaceCodeColumn({
  codeSlot,
  compileSlot,
  outputPanelRef,
  compilationPanelSize,
  outputPanelMinPercent,
  outputPanelManuallyResizedRef,
  compilePanelClassName,
  compilePanelStyle,
  groupId,
  editorPanelId,
  outputPanelId,
  outputResizerTestId,
}: WorkspaceCodeColumnProps) {
  return (
    <ResizablePanelGroup
      direction="vertical"
      className="h-full workspace-code-layout"
      id={groupId}
    >
      <ResizablePanel
        defaultSize={97}
        minSize={30}
        id={editorPanelId}
        className="workspace-editor-panel"
      >
        <div className="h-full flex flex-col">{codeSlot}</div>
      </ResizablePanel>
      <ResizableHandle
        withHandle
        data-testid={outputResizerTestId}
        className="workspace-editor-output-handle"
        onDragging={(isDragging) => {
          if (isDragging) outputPanelManuallyResizedRef.current = true;
        }}
      />
      <ResizablePanel
        ref={outputPanelRef}
        defaultSize={Math.max(compilationPanelSize, outputPanelMinPercent)}
        minSize={outputPanelMinPercent}
        id={outputPanelId}
        className={compilePanelClassName}
        style={compilePanelStyle}
      >
        {compileSlot}
      </ResizablePanel>
    </ResizablePanelGroup>
  );
}

function canTutorRequest(tutor: TutorPanelState): boolean {
  return tutor.capabilities.canUseTutor && tutor.credential.trim().length > 0;
}


type TutorView = "step" | "history" | "settings";

function TutorStatusIcon({ tutor, tutorReady }: { readonly tutor?: TutorPanelState; readonly tutorReady: boolean }) {
  const t = useTutorCoreStrings();
  const visual = getTutorQuestionVisualState({
    labels: t.status,
    tutorReady,
    // The answered question waits for `Weiter`, not for an answer.
    question: tutor && !tutor.awaitingNext ? tutor.question : null,
    isLoading: tutor?.isLoading ?? false,
    error: tutor?.error ?? null,
  });
  const statusClassName = getStatusTextClass(tutorReady ? "success" : "idle");
  const animationClassName = visual.animation ? `toolbar-icon-button-animation-${visual.animation}` : "";
  return (
    <span role="img" aria-label={visual.label} title={visual.label} className="flex" data-testid="tutor-status-icon">
      <GraduationCap className={`${statusClassName} ${animationClassName}`} aria-hidden="true" />
    </span>
  );
}

function TutorMenu({ tutor, tutorReady, onSettings, onNewRound }: {
  readonly tutor: TutorPanelState;
  readonly tutorReady: boolean;
  readonly onSettings: () => void;
  readonly onNewRound: () => void;
}) {
  const t = useTutorCoreStrings();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <ToolbarIconButton
          type="button"
          icon={<Ellipsis aria-hidden="true" />}
          label={t.panel.moreActions}
          status="bright"
          data-testid="tutor-menu"
        />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72 max-w-[calc(100vw-2rem)]">
        <DropdownMenuItem onSelect={onSettings} disabled={!tutor.capabilities.canConfigureTutor} data-testid="tutor-api-key-action">
          <Settings aria-hidden="true" />
          {t.panel.settings}
        </DropdownMenuItem>
        <DropdownMenuItem
          onSelect={onNewRound}
          disabled={!tutorReady || tutor.isLoading}
          className="items-start"
          data-testid="tutor-new-round-action"
        >
          <MessageCirclePlus aria-hidden="true" className="mt-0.5" />
          <span className="flex flex-col whitespace-normal">
            <span>{t.panel.newRound}</span>
            <span className="text-ui-xs text-muted-foreground">{t.panel.newRoundDescription}</span>
          </span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The start screen offers the aspects of the sketch before the first question. */
function showsStartScreen(tutor: TutorPanelState | undefined, view: TutorView): boolean {
  if (!tutor || view !== "step" || !canTutorRequest(tutor)) return false;
  return tutor.question === null && readTutorAspectPlanning();
}

function hasTutorHistory(tutor: TutorPanelState): boolean {
  return tutor.transcript.length > 0 || tutor.focusProgress !== null;
}

function tutorPanelActions(
  tutor: TutorPanelState,
  request: string | TutorSketch,
  setView: (view: TutorView) => void,
): TutorPanelActions {
  return {
    startQuestion: () => {
      ensureExternalExamplesCatalog();
      void tutor.generateQuestion(request, startAspectFocus(tutor.startAspects, tutor.aspectFocus));
    },
    // Back to the start screen: the learner can change the aspect before the first question is asked.
    startNewRound: () => {
      setView("step");
      tutor.resetDialog();
    },
    submitAnswer: () => {
      void tutor.submitAnswer(request);
    },
    requestSupport: (action) => {
      void tutor.requestSupport(action, request);
    },
    openSettings: () => setView("settings"),
    chooseAspect: (aspectId) => tutor.setAspectFocus(aspectId, request),
    continueToNextQuestion: tutor.continueToNextQuestion,
    retry: tutor.retryFor(request),
    retryWithAutomatic: tutor.retryWithAutomaticFor?.(request) ?? null,
  };
}

function TutorHeaderActions({ tutor, tutorReady, view, setView, actions, debugMode }: {
  readonly tutor: TutorPanelState;
  readonly tutorReady: boolean;
  readonly view: TutorView;
  readonly setView: (value: TutorView) => void;
  readonly actions: TutorPanelActions;
  readonly debugMode: boolean;
}) {
  const t = useTutorCoreStrings();
  return (
    <>
      {debugMode && tutor.lastUsedModel && (
        <span
          className="max-w-32 truncate text-ui-xs text-muted-foreground"
          data-testid="tutor-last-used-model"
          title={t.panel.lastUsedModel(tutor.lastUsedModel)}
        >
          {tutor.lastUsedModel}
          {tutor.lastAnswerSubstitute ? t.panel.substituteModel : ""}
        </span>
      )}
      {hasTutorHistory(tutor) && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="px-2"
          aria-pressed={view === "history"}
          onClick={() => setView(view === "history" ? "step" : "history")}
          data-testid="tutor-history-action"
        >
          <History aria-hidden="true" />
          {t.panel.history}
        </Button>
      )}
      <TutorMenu tutor={tutor} tutorReady={tutorReady} onSettings={actions.openSettings} onNewRound={actions.startNewRound} />
    </>
  );
}

function TutorEmptyPanel() {
  return (
    <div className="flex flex-1 items-start justify-start p-4 text-left text-muted-foreground">
      <div className="w-full rounded-md border border-dashed p-4">
        <p className="font-medium text-foreground">Learning questions panel</p>
        <p className="mt-1 text-ui-sm">Placeholder for the future Tutor integration.</p>
      </div>
    </div>
  );
}

function TutorPlaceholder({
  className,
  style,
  code = "",
  sketch,
  tutor,
  debugMode = false,
}: {
  readonly className?: string;
  readonly style?: React.CSSProperties;
  readonly code?: string;
  /** The whole project and board; without it the Tutor sees `code` alone. */
  readonly sketch?: TutorSketch;
  readonly tutor?: TutorPanelState;
  readonly debugMode?: boolean;
}) {
  const tutorLanguage = useTutorLanguage();
  const [view, setView] = useState<TutorView>("step");
  const tutorReady = tutor ? canTutorRequest(tutor) : false;
  const tutorIdentityClassName = getStatusTextClass(tutorReady ? "success" : "idle");
  const request = sketch ?? code;
  const startScreen = showsStartScreen(tutor, view);
  const refreshStartAspects = tutor?.refreshStartAspects;
  useEffect(() => {
    if (startScreen && refreshStartAspects) refreshStartAspects(request);
  }, [refreshStartAspects, request, startScreen]);

  const panel = tutor ? { tutor, view, setView, actions: tutorPanelActions(tutor, request, setView) } : null;

  return (
    <section
      className={`h-full w-full overflow-hidden bg-background ${className ?? ""}`}
      style={style}
      aria-label="Tutor"
      lang={tutorLanguage}
      data-testid="tutor-panel"
    >
      <div className="flex h-full flex-col">
        <PanelHeader
          title={<span className={tutorIdentityClassName}>Tutor</span>}
          icon={<TutorStatusIcon tutor={tutor} tutorReady={tutorReady} />}
          actions={panel ? <TutorHeaderActions {...panel} tutorReady={tutorReady} debugMode={debugMode} /> : undefined}
        />
        {panel ? <TutorPanelContent {...panel} /> : <TutorEmptyPanel />}
      </div>
    </section>
  );
}

function TutorPanelContent({
  tutor,
  view,
  setView,
  actions,
}: {
  readonly tutor: TutorPanelState;
  readonly view: TutorView;
  readonly setView: (value: TutorView) => void;
  readonly actions: TutorPanelActions;
}) {
  const credentialConfigured = tutor.credential.trim().length > 0;
  const autoLoadedForRef = useRef<string | null>(null);
  const modelLoadKey = tutor.credential;
  const showSettings = view === "settings";
  const { loadModels, modelsLoading } = tutor;

  useEffect(() => {
    // Without a key the list is empty; the same key entered again, also for another provider, loads it anew.
    if (!showSettings || !credentialConfigured) {
      autoLoadedForRef.current = null;
      return;
    }
    if (modelsLoading || autoLoadedForRef.current === modelLoadKey) return;
    autoLoadedForRef.current = modelLoadKey;
    void loadModels();
  }, [credentialConfigured, modelLoadKey, showSettings, loadModels, modelsLoading]);

  if (showSettings) {
    return (
      <React.Suspense fallback={null}>
        <TutorSettingsView tutor={tutor} hasQuestion={tutor.question !== null} onApply={() => setView("step")} />
      </React.Suspense>
    );
  }
  if (view === "history") {
    return (
      <React.Suspense fallback={null}>
        <TutorHistoryView
          transcript={tutor.transcript}
          focusProgress={tutor.focusProgress}
          sessionRating={tutor.sessionRating}
          ratedAnswerCount={tutor.ratedAnswerCount}
          onBack={() => setView("step")}
        />
      </React.Suspense>
    );
  }
  return (
    <React.Suspense fallback={null}>
      <TutorLearningStep tutor={tutor} actions={actions} />
    </React.Suspense>
  );
}

export function TutorWorkspacePlaceholder({
  className,
  style,
  code,
  sketch,
  tutor,
  debugMode,
}: {
  readonly className?: string;
  readonly style?: React.CSSProperties;
  readonly code?: string;
  readonly sketch?: TutorSketch;
  readonly tutor?: TutorPanelState;
  readonly debugMode?: boolean;
}) {
  return <TutorPlaceholder className={className} style={style} code={code} sketch={sketch} tutor={tutor} debugMode={debugMode} />;
}
