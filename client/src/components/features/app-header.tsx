import type { BoardId, BoardStatus } from "@shared/boards";
import React from "react";
import { Cpu, Loader2, Play, Square, Pause } from "lucide-react";
import clsx from "clsx";
import { Button } from "@/components/ui/button";
import type { SimulationStatus, ClientState } from "@shared/types/arduino.types";
import type { CompilationStatus } from "@/types/compilation.types";
import {
  Menubar,
  MenubarMenu,
  MenubarTrigger,
  MenubarContent,
  MenubarItem,
  MenubarSeparator,
  MenubarShortcut,
  MenubarSub,
  MenubarSubTrigger,
  MenubarSubContent,
  MenubarRadioGroup,
  MenubarRadioItem,
} from "@/components/ui/menubar";
import { getServerCapabilities, type ServerCapabilities } from "@/lib/server-capabilities";

export interface BoardMenuEntry {
  readonly id: BoardId;
  readonly displayName: string;
  readonly status: BoardStatus;
}

interface AppHeaderProps {
  readonly isMobile?: boolean;
  readonly simulationStatus: SimulationStatus;
  readonly compilationStatus: CompilationStatus;
  readonly dockerGccPhase: "idle" | "queued" | "active";
  readonly hasFirstOutput: boolean;
  readonly pendingExternalStart?: boolean;
  readonly simulateDisabled: boolean;
  readonly capabilities?: ServerCapabilities;
  readonly isCompiling: boolean;
  readonly isStarting: boolean;
  readonly isStopping: boolean;
  readonly isPausing: boolean;
  readonly isResuming: boolean;
  readonly onSimulate: () => void;
  readonly onStop: () => void;
  readonly onPause: () => void;
  readonly onResume: () => void;
  readonly board: string;
  /** Boards the server offers (Tools → Board); `planned` ones are listed but not selectable. */
  readonly boards?: ReadonlyArray<BoardMenuEntry>;
  readonly boardId?: BoardId;
  readonly onBoardChange?: (board: BoardId) => void;
  readonly baudRate: number;
  readonly simulationTimeout: number;
  readonly onTimeoutChange: (timeout: number) => void;
  readonly isMac: boolean;
  /** Replaces the project with the empty sketch of the Arduino IDE; the item is shown only with this handler. */
  readonly onNewSketch?: () => void;
  readonly onFileAdd: () => void;
  readonly onFileRename: () => void;
  readonly onFormatCode: () => void;
  readonly onLoadFiles: () => void;
  readonly onDownloadAllFiles: () => void;
  /** Sketch → Libraries… (SSOT Libraries §5.1). */
  readonly onOpenLibraries?: () => void;
  readonly onSettings: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onCut: () => void;
  readonly onCopy: () => void;
  readonly onPaste: () => void;
  readonly onSelectAll: () => void;
  readonly onGoToLine: () => void;
  readonly onFind: () => void;
  readonly onCompile: () => void;
  readonly onCompileAndStart: () => void;
  readonly onOutputPanelToggle: () => void;
  readonly showCompilationOutput: boolean;
  readonly workspaceControls?: React.ReactNode;
  readonly rightSlot?: React.ReactNode;
}

// ─── Module-level helpers (keep AppHeader CC below 15) ───────────────────────

function _computeHeaderCenter(
  headerEl: HTMLElement,
  leftEl: HTMLElement,
  centerEl: HTMLElement,
): number {
  const headerRect = headerEl.getBoundingClientRect();
  const leftRect = leftEl.getBoundingClientRect();
  const centerRect = centerEl.getBoundingClientRect();
  const gap = 12;
  const leftEdge = leftRect.left - headerRect.left;
  const minCenter = leftEdge + leftRect.width + gap + centerRect.width / 2;
  return Math.max(headerRect.width / 2, minCenter);
}

function _getSimulateAction(
  status: SimulationStatus,
  onStop: () => void,
  onResume: () => void,
  onSimulate: () => void,
): () => void {
  if (status === "running") return onStop;
  if (status === "paused") return onResume;
  return onSimulate;
}

function _getSimulateAriaLabel(clientState: ClientState): string {
  if (clientState === "RUNNING" || clientState === "RUNNING_STARTING") return "Stop Simulation";
  if (clientState === "PAUSED") return "Resume Simulation";
  if (clientState === "QUEUED_FOR_COMPILING") return "Waiting for compile slot";
  if (clientState === "COMPILING") return "Compiling code";
  if (clientState === "QUEUED_FOR_SIMULATION") return "Waiting for simulation slot";
  return "Start Simulation";
}

function _getSimulateText(clientState: ClientState): string {
  if (clientState === "PAUSED") return "Resume";
  if (clientState === "IDLE" || clientState === "ERROR") return "Start";
  return "Stop";
}

function _getDesktopSimulateButtonClass(
  clientState: ClientState,
  disabled: boolean,
): string {
  return clsx(
    "h-[var(--ui-button-height)] min-w-[10rem] px-4 pr-12 flex items-center justify-center gap-2 relative rounded-md border shadow-xs",
    "text-on-action font-medium transition-colors",
    {
      "bg-run-stop hover:bg-run-stop-hover": clientState === "RUNNING" && !disabled,
      "bg-primary hover:bg-primary-hover":
        (clientState === "IDLE" || clientState === "PAUSED" || clientState === "ERROR") && !disabled,
      "bg-action-busy hover:bg-action-busy":
        (clientState === "QUEUED_FOR_COMPILING" ||
          clientState === "COMPILING" ||
          clientState === "QUEUED_FOR_SIMULATION" ||
          clientState === "RUNNING_STARTING") &&
        !disabled,
      "opacity-50 cursor-not-allowed bg-action-busy hover:bg-action-busy": disabled,
    },
  );
}

function getMobileSimulateIcon(isLoading: boolean, isRunning: boolean): React.JSX.Element {
  if (isLoading) return <Loader2 className="!h-7 !w-7 animate-spin shrink-0" />;
  if (isRunning) return <Square className="!h-7 !w-7 shrink-0" />;
  return <Play className="!h-7 !w-7 shrink-0" />;
}

function _getMobileSimulateButtonClass(
  clientState: ClientState,
  disabled: boolean,
): string {
  return clsx(
    "!h-[var(--ui-button-height)] !min-h-[var(--ui-button-height)] min-w-[11rem] px-5 pr-14 flex items-center justify-center gap-2 relative",
    "!text-on-action font-medium transition-colors whitespace-nowrap",
    {
      "!bg-run-stop hover:!bg-run-stop-hover": clientState === "RUNNING" && !disabled,
      "!bg-primary hover:!bg-primary-hover":
        (clientState === "IDLE" || clientState === "PAUSED" || clientState === "ERROR") && !disabled,
      "!bg-action-busy hover:!bg-action-busy":
        (clientState === "QUEUED_FOR_COMPILING" ||
          clientState === "COMPILING" ||
          clientState === "QUEUED_FOR_SIMULATION" ||
          clientState === "RUNNING_STARTING") &&
        !disabled,
      "opacity-50 cursor-not-allowed bg-action-busy hover:!bg-action-busy": disabled,
    },
  );
}

// ─── ClientState derivation for button ───────────────────────────────────────

function _deriveClientStateForButton(
  simulationStatus: SimulationStatus,
  compilationStatus: CompilationStatus,
  dockerGccPhase: "idle" | "queued" | "active",
  pendingExternalStart: boolean,
): ClientState {
  if (pendingExternalStart) return "QUEUED_FOR_COMPILING";
  if (compilationStatus === "compiling") return "COMPILING";
  // The runner reports "running" before its sandbox compilation completes.
  // Keep the spinner only while that explicit compiler state is active. A
  // sketch without serial output or pin changes is nevertheless running and
  // must not leave the control in a perpetual loading state.
  if (simulationStatus === "running") {
    return dockerGccPhase === "active" ? "RUNNING_STARTING" : "RUNNING";
  }
  if (simulationStatus === "paused") return "PAUSED";
  if (dockerGccPhase === "queued") return "QUEUED_FOR_COMPILING";
  if (dockerGccPhase === "active") return "COMPILING";
  if (simulationStatus === "queued") return "QUEUED_FOR_SIMULATION";
  if (compilationStatus === "error") return "ERROR";
  return "IDLE";
}

// ─── Sub-components ───────────────────────────────────────────────────────────

interface PauseButtonProps {
  readonly isPausing: boolean;
  readonly simulateDisabled: boolean;
  readonly isLoading: boolean;
  readonly onPause: () => void;
  readonly isMobile?: boolean;
}

function PauseButton({ isPausing, simulateDisabled, isLoading, onPause, isMobile = false }: PauseButtonProps) {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!simulateDisabled && !isLoading) onPause();
  };
  const handleMouseDown = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      e.stopPropagation();
      if (!simulateDisabled && !isLoading) onPause();
    }
  };
  return (
    <Button
      type="button"
      variant="pauseEnd"
      size="fill"
      className={clsx("absolute right-0 top-0 bottom-0 z-10", isMobile && "w-[var(--ui-button-height)]")}
      onClick={handleClick}
      onMouseDown={handleMouseDown}
      onKeyDown={handleKeyDown}
      aria-label="Pause Simulation"
      title={simulateDisabled ? "Server connection required" : "Pause"}
      disabled={simulateDisabled || isLoading}
    >
      {isPausing ? (
        <Loader2 className={clsx("animate-spin text-pause-foreground", isMobile ? "!h-7 !w-7" : "h-3 w-3")} />
      ) : (
        <Pause className={clsx("text-pause-foreground", isMobile ? "!h-7 !w-7" : "h-3 w-3")} />
      )}
    </Button>
  );
}

interface DesktopSimulateIconProps {
  readonly isLoading: boolean;
  readonly isRunning: boolean;
}

function DesktopSimulateIcon({ isLoading, isRunning }: DesktopSimulateIconProps) {
  return (
    <div className="relative w-4 h-4">
      <Play
        className={clsx("absolute inset-0 m-auto h-4 w-4 transition-all duration-200", {
          "opacity-100 scale-100": !isLoading && !isRunning,
          "opacity-0 scale-75": isLoading || isRunning,
        })}
      />
      <Square
        className={clsx("absolute inset-0 m-auto h-4 w-4 transition-all duration-200", {
          "opacity-100 scale-100": !isLoading && isRunning,
          "opacity-0 scale-75": isLoading || !isRunning,
        })}
      />
      <Loader2
        className={clsx("absolute inset-0 m-auto h-4 w-4 animate-spin transition-opacity duration-150", {
          "opacity-100": isLoading,
          "opacity-0": !isLoading,
        })}
      />
    </div>
  );
}

interface MobileSimulateContentProps {
  readonly isLoading: boolean;
  readonly isRunning: boolean;
  readonly text: string;
}

function MobileSimulateContent({ isLoading, isRunning, text }: MobileSimulateContentProps) {
  const icon = getMobileSimulateIcon(isLoading, isRunning);
  return (
    <div
      className={clsx("flex items-center gap-2", {
        "absolute left-1/2 -translate-x-1/2": !isRunning,
      })}
    >
      {icon}
      <span>{text}</span>
    </div>
  );
}

interface DesktopMenuBarProps {
  readonly canCompile?: boolean;
  readonly isMac: boolean;
  readonly board: string;
  /** Boards the server offers (Tools → Board); `planned` ones are listed but not selectable. */
  readonly boards?: ReadonlyArray<BoardMenuEntry>;
  readonly boardId?: BoardId;
  readonly onBoardChange?: (board: BoardId) => void;
  readonly baudRate: number;
  readonly simulationTimeout: number;
  readonly showCompilationOutput: boolean;
  /** Replaces the project with the empty sketch of the Arduino IDE; the item is shown only with this handler. */
  readonly onNewSketch?: () => void;
  readonly onFileAdd: () => void;
  readonly onFileRename: () => void;
  readonly onFormatCode: () => void;
  readonly onLoadFiles: () => void;
  readonly onDownloadAllFiles: () => void;
  /** Sketch → Libraries… (SSOT Libraries §5.1). */
  readonly onOpenLibraries?: () => void;
  readonly onSettings: () => void;
  readonly onUndo: () => void;
  readonly onRedo: () => void;
  readonly onCut: () => void;
  readonly onCopy: () => void;
  readonly onPaste: () => void;
  readonly onSelectAll: () => void;
  readonly onGoToLine: () => void;
  readonly onFind: () => void;
  readonly onCompile: () => void;
  readonly onCompileAndStart: () => void;
  readonly onOutputPanelToggle: () => void;
  readonly onTimeoutChange: (timeout: number) => void;
}

/** Tools → Board: a radio list of the offered boards, or the plain name while the page gives no list. */
function BoardMenu({ board, boards, boardId, onBoardChange }: {
  readonly board: string;
  readonly boards?: ReadonlyArray<BoardMenuEntry>;
  readonly boardId?: BoardId;
  readonly onBoardChange?: (board: BoardId) => void;
}) {
  if (!boards || boards.length === 0 || !boardId || !onBoardChange) {
    return (
      <MenubarItem className="cursor-default" onSelect={(e) => e.preventDefault()}>
        <div className="flex items-center justify-between w-full">
          <span>Board:</span>
          <span className="ui-type-menu-item text-muted-foreground">{board}</span>
        </div>
      </MenubarItem>
    );
  }
  return (
    <MenubarSub>
      <MenubarSubTrigger className="w-full text-left" data-testid="menu-board">
        <span className="flex items-center justify-between w-full gap-3">
          <span>Board</span>
          <span className="ui-type-menu-item text-muted-foreground">{board}</span>
        </span>
      </MenubarSubTrigger>
      <MenubarSubContent>
        <MenubarRadioGroup value={boardId} onValueChange={(value) => onBoardChange(value as BoardId)}>
          {boards.map((entry) => (
            <MenubarRadioItem
              key={entry.id}
              value={entry.id}
              disabled={entry.status === "planned"}
              title={entry.status === "planned" ? "Not available yet" : undefined}
            >
              {entry.displayName}
              {entry.status === "preview" && <span className="ml-2 text-muted-foreground">(preview)</span>}
              {entry.status === "planned" && <span className="ml-2 text-muted-foreground">(planned)</span>}
            </MenubarRadioItem>
          ))}
        </MenubarRadioGroup>
      </MenubarSubContent>
    </MenubarSub>
  );
}

export function DesktopMenuBar({
  canCompile = true,
  isMac,
  board,
  boards,
  boardId,
  onBoardChange,
  baudRate,
  simulationTimeout,
  showCompilationOutput,
  onNewSketch,
  onFileAdd,
  onFileRename,
  onFormatCode,
  onLoadFiles,
  onDownloadAllFiles,
  onOpenLibraries,
  onSettings,
  onUndo,
  onRedo,
  onCut,
  onCopy,
  onPaste,
  onSelectAll,
  onGoToLine,
  onFind,
  onCompile,
  onCompileAndStart,
  onOutputPanelToggle,
  onTimeoutChange,
}: DesktopMenuBarProps) {
  const [openMenu, setOpenMenu] = React.useState("");
  const openMenuRef = React.useRef("");
  const menuSwitchPending = React.useRef(false);

  const setCurrentOpenMenu = React.useCallback((menu: string) => {
    openMenuRef.current = menu;
    setOpenMenu(menu);
  }, []);

  const markMenuSwitchPending = React.useCallback((menu: string) => {
    if (openMenuRef.current && openMenuRef.current !== menu) {
      menuSwitchPending.current = true;
      setCurrentOpenMenu(menu);
    } else if (!openMenuRef.current) {
      menuSwitchPending.current = false;
    }
  }, [setCurrentOpenMenu]);

  const clearMenuSwitchPending = React.useCallback(() => {
    menuSwitchPending.current = false;
  }, []);

  const markMenuPointerDown = React.useCallback(() => {
    menuSwitchPending.current = true;
  }, []);

  React.useEffect(() => {
    const clearPendingOnOutsidePointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        !(target instanceof Element) ||
        (!target.closest("[data-top-level-menu-trigger]") &&
          !target.closest("[data-radix-menu-content]"))
      ) {
        clearMenuSwitchPending();
        setCurrentOpenMenu("");
      }
    };

    document.addEventListener("pointerdown", clearPendingOnOutsidePointerDown, true);
    return () => document.removeEventListener("pointerdown", clearPendingOnOutsidePointerDown, true);
  }, [clearMenuSwitchPending, setCurrentOpenMenu]);

  const handleMenuValueChange = React.useCallback((value: string) => {
    if (value === "") {
      if (menuSwitchPending.current) {
        return;
      }
      setCurrentOpenMenu("");
      return;
    }

    setCurrentOpenMenu(value);
  }, [setCurrentOpenMenu]);

  return (
    <Menubar
      value={openMenu}
      onValueChange={handleMenuValueChange}
      className="app-menu no-drag border-0 p-0 h-auto shrink-0"
    >
      {/* File Menu */}
      <MenubarMenu value="file">
        <MenubarTrigger
          data-top-level-menu-trigger
          onPointerDown={markMenuPointerDown}
          onPointerEnter={() => markMenuSwitchPending("file")}
          onPointerLeave={clearMenuSwitchPending}
          onPointerUp={clearMenuSwitchPending}
        >
          File
        </MenubarTrigger>
        <MenubarContent
          onKeyDown={(event) => event.key === "Escape" && clearMenuSwitchPending()}
        >
          {onNewSketch && (
            <MenubarItem onSelect={() => onNewSketch()}>
              New Sketch
              <MenubarShortcut>
                {isMac ? "⌥⌘N" : "Ctrl+Alt+N"}
              </MenubarShortcut>
            </MenubarItem>
          )}
          <MenubarItem onSelect={() => onFileAdd()}>
            New File
            <MenubarShortcut>
              {isMac ? "⇧⌥⌘N" : "Ctrl+Alt+Shift+N"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onFileRename()}>
            Rename
          </MenubarItem>
          <MenubarItem onSelect={() => onFormatCode()}>
            Format Code
            <MenubarShortcut>
              {isMac ? "⇧⌘F" : "Ctrl+Shift+F"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onLoadFiles()}>
            Load Files
          </MenubarItem>
          <MenubarItem onSelect={() => onDownloadAllFiles()}>
            Save All Files
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => onSettings()}>
            Settings
            <MenubarShortcut>
              {isMac ? "⌘," : "Ctrl+,"}
            </MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      {/* Edit Menu */}
      <MenubarMenu value="edit">
        <MenubarTrigger
          data-top-level-menu-trigger
          onPointerDown={markMenuPointerDown}
          onPointerEnter={() => markMenuSwitchPending("edit")}
          onPointerLeave={clearMenuSwitchPending}
          onPointerUp={clearMenuSwitchPending}
        >
          Edit
        </MenubarTrigger>
        <MenubarContent
          onKeyDown={(event) => event.key === "Escape" && clearMenuSwitchPending()}
        >
          <MenubarItem onSelect={() => onUndo()}>
            Undo
            <MenubarShortcut>
              {isMac ? "⌘Z" : "Ctrl+Z"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onRedo()}>
            Redo
            <MenubarShortcut>
              {isMac ? "⇧⌘Z" : "Ctrl+Y"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => onCut()}>
            Cut
            <MenubarShortcut>
              {isMac ? "⌘X" : "Ctrl+X"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onCopy()}>
            Copy
            <MenubarShortcut>
              {isMac ? "⌘C" : "Ctrl+C"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onPaste()}>
            Paste
            <MenubarShortcut>
              {isMac ? "⌘V" : "Ctrl+V"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onSelectAll()}>
            Select All
            <MenubarShortcut>
              {isMac ? "⌘A" : "Ctrl+A"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem onSelect={() => onGoToLine()}>
            Go to Line…
            <MenubarShortcut>
              {isMac ? "⌘G" : "Ctrl+G"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarItem onSelect={() => onFind()}>
            Find
            <MenubarShortcut>
              {isMac ? "⌘F" : "Ctrl+F"}
            </MenubarShortcut>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      {/* Sketch Menu */}
      <MenubarMenu value="sketch">
        <MenubarTrigger
          data-top-level-menu-trigger
          onPointerDown={markMenuPointerDown}
          onPointerEnter={() => markMenuSwitchPending("sketch")}
          onPointerLeave={clearMenuSwitchPending}
          onPointerUp={clearMenuSwitchPending}
        >
          Sketch
        </MenubarTrigger>
        <MenubarContent
          onKeyDown={(event) => event.key === "Escape" && clearMenuSwitchPending()}
        >
          <MenubarItem
            disabled={!canCompile}
            title={canCompile ? undefined : "Server connection required"}
            onSelect={() => onCompile()}
          >
            Compile
            <MenubarShortcut>F5</MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          <MenubarItem
            disabled={!canCompile}
            title={canCompile ? undefined : "Server connection required"}
            onSelect={() => onCompileAndStart()}
          >
            Compile/Upload
            <MenubarShortcut>
              {isMac ? "⌘U" : "Ctrl+U"}
            </MenubarShortcut>
          </MenubarItem>
          <MenubarSeparator />
          {onOpenLibraries && (
            <>
              <MenubarItem onSelect={() => onOpenLibraries()}>Libraries…</MenubarItem>
              <MenubarSeparator />
            </>
          )}
          <MenubarItem onSelect={() => onOutputPanelToggle()}>
            <div className="flex items-center justify-between w-full">
              <span>Output Panel</span>
              {showCompilationOutput && (
                <span className="ui-type-menu-item">✓</span>
              )}
            </div>
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>

      {/* Tools Menu */}
      <MenubarMenu value="tools">
        <MenubarTrigger
          data-top-level-menu-trigger
          onPointerDown={markMenuPointerDown}
          onPointerEnter={() => markMenuSwitchPending("tools")}
          onPointerLeave={clearMenuSwitchPending}
          onPointerUp={clearMenuSwitchPending}
        >
          Tools
        </MenubarTrigger>
        <MenubarContent
          onKeyDown={(event) => event.key === "Escape" && clearMenuSwitchPending()}
        >
          <BoardMenu board={board} boards={boards} boardId={boardId} onBoardChange={onBoardChange} />
          <MenubarItem
            className="cursor-default"
            onSelect={(e) => e.preventDefault()}
          >
            <div className="flex items-center justify-between w-full">
              <span>Baud Rate:</span>
              <span className="ui-type-menu-item text-muted-foreground">
                {baudRate}
              </span>
            </div>
          </MenubarItem>
          <MenubarSub>
            <MenubarSubTrigger className="w-full text-left">
              Timeout
            </MenubarSubTrigger>
            <MenubarSubContent>
              <MenubarRadioGroup
                value={String(simulationTimeout)}
                onValueChange={(v) => onTimeoutChange(Number(v))}
              >
                <MenubarRadioItem value="5">5s</MenubarRadioItem>
                <MenubarRadioItem value="10">10s</MenubarRadioItem>
                <MenubarRadioItem value="30">30s</MenubarRadioItem>
                <MenubarRadioItem value="60">60s</MenubarRadioItem>
                <MenubarRadioItem value="120">2min</MenubarRadioItem>
                <MenubarRadioItem value="300">5min</MenubarRadioItem>
              </MenubarRadioGroup>
            </MenubarSubContent>
          </MenubarSub>
        </MenubarContent>
      </MenubarMenu>

      {/* Help Menu */}
      <MenubarMenu value="help">
        <MenubarTrigger
          data-top-level-menu-trigger
          onPointerDown={markMenuPointerDown}
          onPointerEnter={() => markMenuSwitchPending("help")}
          onPointerLeave={clearMenuSwitchPending}
          onPointerUp={clearMenuSwitchPending}
        >
          Help
        </MenubarTrigger>
        <MenubarContent
          onKeyDown={(event) => event.key === "Escape" && clearMenuSwitchPending()}
        >
          <MenubarItem
            onSelect={() => {
              globalThis.open(
                "https://github.com/MoDevIO/UnoSim",
                "_blank",
                "noopener",
              );
            }}
          >
            Github
          </MenubarItem>
        </MenubarContent>
      </MenubarMenu>
    </Menubar>
  );
}

/** Compiling, waiting for a slot or starting: the simulate button shows a spinner. */
const BUSY_CLIENT_STATES: ReadonlySet<ClientState> = new Set<ClientState>([
  "QUEUED_FOR_COMPILING",
  "COMPILING",
  "QUEUED_FOR_SIMULATION",
  "RUNNING_STARTING",
]);

/** Everything the simulate button and the pause button at its end need, for both headers. */
interface SimulateControl {
  readonly clientState: ClientState;
  readonly disabled: boolean;
  readonly isLoading: boolean;
  readonly isRunning: boolean;
  readonly isPausing: boolean;
  readonly label: string;
  readonly text: string;
  readonly title: string | undefined;
  readonly onClick: () => void;
  readonly onPause: () => void;
}

function _simulateControl(
  props: AppHeaderProps,
  capabilities: ServerCapabilities,
): SimulateControl {
  const { simulationStatus, isPausing, onPause } = props;
  const clientState = _deriveClientStateForButton(
    simulationStatus,
    props.compilationStatus,
    props.dockerGccPhase,
    props.pendingExternalStart ?? false,
  );
  const isOperationPending =
    props.isCompiling || props.isStarting || props.isStopping || isPausing || props.isResuming;
  return {
    clientState,
    disabled: props.simulateDisabled || !capabilities.canSimulate,
    isLoading: isOperationPending || BUSY_CLIENT_STATES.has(clientState),
    isRunning: simulationStatus === "running",
    isPausing,
    label: _getSimulateAriaLabel(clientState),
    text: _getSimulateText(clientState),
    title: capabilities.canSimulate ? undefined : "Server connection required",
    onClick: _getSimulateAction(simulationStatus, props.onStop, props.onResume, props.onSimulate),
    onPause,
  };
}

/** Keeps the simulate button in the middle of the header, but never on top of the menus left of it. */
function useHeaderCenter() {
  const headerRef = React.useRef<HTMLElement | null>(null);
  const leftGroupRef = React.useRef<HTMLDivElement | null>(null);
  const centerGroupRef = React.useRef<HTMLDivElement | null>(null);
  const [centerLeft, setCenterLeft] = React.useState<number | null>(null);

  React.useLayoutEffect(() => {
    const headerEl = headerRef.current;
    const leftEl = leftGroupRef.current;
    const centerEl = centerGroupRef.current;
    if (!headerEl || !leftEl || !centerEl) return;

    const computeCenter = () => {
      setCenterLeft(_computeHeaderCenter(headerEl, leftEl, centerEl));
    };

    computeCenter();
    const observer = new ResizeObserver(computeCenter);
    observer.observe(headerEl);
    observer.observe(leftEl);
    observer.observe(centerEl);
    return () => observer.disconnect();
  }, []);

  return { headerRef, leftGroupRef, centerGroupRef, centerLeft };
}

function SimulatePauseButton({ simulate, isMobile }: { readonly simulate: SimulateControl; readonly isMobile: boolean }) {
  if (simulate.clientState !== "RUNNING") return null;
  return (
    <PauseButton
      isPausing={simulate.isPausing}
      simulateDisabled={simulate.disabled}
      isLoading={simulate.isLoading}
      onPause={simulate.onPause}
      isMobile={isMobile}
    />
  );
}

function DesktopHeader({ simulate, menuBar, workspaceControls, rightSlot }: {
  readonly simulate: SimulateControl;
  readonly menuBar: React.ReactNode;
  readonly workspaceControls: React.ReactNode;
  readonly rightSlot: React.ReactNode;
}) {
  const { headerRef, leftGroupRef, centerGroupRef, centerLeft } = useHeaderCenter();
  return (
    <header
      ref={headerRef}
      className="app-navbar app-region-drag backdrop-blur shadow-lg bg-card border-b border-border px-[var(--header-padding-x)] py-[var(--header-padding-y)] relative flex items-center overflow-x-hidden overflow-y-hidden whitespace-nowrap w-full h-[var(--ui-header-height)]"
    >
      {/* Left: Logo + Title */}
      <div
        ref={leftGroupRef}
        className="flex items-center gap-4 min-w-0 shrink-0 justify-start"
      >
        <div className="flex items-center gap-2 min-w-0 shrink-0">
          <Cpu
            className="text-panel-title opacity-95 h-5 w-5 shrink-0"
            strokeWidth={1.67}
          />
          <h1 className="ui-type-toolbar font-semibold truncate select-none">
            UnoSim
          </h1>
        </div>
        {menuBar}
      </div>

      <div className="flex-1" />

      {/* Center: Simulate Button */}
      <div
        ref={centerGroupRef}
        className="absolute top-1/2"
        style={{
          left: centerLeft ? `${centerLeft}px` : "50%",
          transform: "translate(-50%, -50%)",
        }}
      >
        <div className="relative flex items-stretch h-fit">
          <Button
            onClick={simulate.onClick}
            disabled={simulate.disabled}
            variant="ghost"
            className={_getDesktopSimulateButtonClass(simulate.clientState, simulate.disabled)}
            data-testid="button-simulate-toggle"
            aria-label={simulate.label}
            title={simulate.title}
          >
            <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 flex items-center gap-2 pointer-events-none">
              <DesktopSimulateIcon isLoading={simulate.isLoading} isRunning={simulate.isRunning} />
              <span className="font-semibold leading-none">{simulate.text}</span>
            </div>
          </Button>
          <SimulatePauseButton simulate={simulate} isMobile={false} />
          {workspaceControls && (
            <div className="absolute left-[calc(100%+var(--space-sm))] top-1/2 -translate-y-1/2">
              {workspaceControls}
            </div>
          )}
        </div>
      </div>

      {/* Right: Optional telemetry/extra controls */}
      <div className="flex-1 flex items-center justify-end min-w-0">
        {rightSlot}
      </div>
    </header>
  );
}

function MobileHeader({ simulate }: { readonly simulate: SimulateControl }) {
  return (
    <header
      data-mobile-header
      className="bg-card border-b border-border px-4 h-[var(--ui-header-height)] flex items-center justify-center flex-nowrap overflow-hidden w-full"
    >
      <div className="flex items-center gap-2 relative h-full">
        <Button
          onClick={simulate.onClick}
          disabled={simulate.disabled}
          variant="ghost"
          className={_getMobileSimulateButtonClass(simulate.clientState, simulate.disabled)}
          data-testid="button-simulate-toggle-mobile"
          aria-label={simulate.label}
          title={simulate.title}
        >
          <MobileSimulateContent isLoading={simulate.isLoading} isRunning={simulate.isRunning} text={simulate.text} />
        </Button>
        <SimulatePauseButton simulate={simulate} isMobile />
      </div>
    </header>
  );
}

/**
 * Unified App Header Component
 * 
 * Provides consistent layout for:
 * - Desktop navbar with menu buttons and centered simulate button
 * - Mobile header with centered simulate button
 * 
 * Features:
 * - Consistent button sizing via --ui-button-height
 * - Proper spacing and overflow handling
 * - Responsive design
 * - Accessibility support
 */
export const AppHeader: React.FC<AppHeaderProps> = (props) => {
  const { isMobile = false, capabilities = getServerCapabilities(true), onNewSketch, onOpenLibraries } = props;
  const simulate = _simulateControl(props, capabilities);
  if (isMobile) return <MobileHeader simulate={simulate} />;
  return (
    <DesktopHeader
      simulate={simulate}
      workspaceControls={props.workspaceControls}
      rightSlot={props.rightSlot}
      menuBar={(
        <DesktopMenuBar
          isMac={props.isMac}
          canCompile={capabilities.canCompile}
          board={props.board}
          boards={props.boards}
          boardId={props.boardId}
          onBoardChange={props.onBoardChange}
          baudRate={props.baudRate}
          simulationTimeout={props.simulationTimeout}
          showCompilationOutput={props.showCompilationOutput}
          {...(onNewSketch ? { onNewSketch } : {})}
          onFileAdd={props.onFileAdd}
          onFileRename={props.onFileRename}
          onFormatCode={props.onFormatCode}
          onLoadFiles={props.onLoadFiles}
          onDownloadAllFiles={props.onDownloadAllFiles}
          {...(onOpenLibraries ? { onOpenLibraries } : {})}
          onSettings={props.onSettings}
          onUndo={props.onUndo}
          onRedo={props.onRedo}
          onCut={props.onCut}
          onCopy={props.onCopy}
          onPaste={props.onPaste}
          onSelectAll={props.onSelectAll}
          onGoToLine={props.onGoToLine}
          onFind={props.onFind}
          onCompile={props.onCompile}
          onCompileAndStart={props.onCompileAndStart}
          onOutputPanelToggle={props.onOutputPanelToggle}
          onTimeoutChange={props.onTimeoutChange}
        />
      )}
    />
  );
};

// default export removed; use named export AppHeader only
