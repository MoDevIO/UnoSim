import React, { useEffect, useMemo, useRef } from "react";
import type { ResizablePanelGroupHandle } from "@/types/resizable-panel";
import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { ToolbarIconButton } from "@/components/ui/toolbar-icon-button";
import { Code2, GraduationCap, Monitor } from "lucide-react";
import { useEventCallback } from "@/hooks/use-event-callback";
import {
  getWorkspaceDefaultSizes,
  getWorkspaceResizePairs,
  type WorkspaceColumn,
  type WorkspaceColumnSizes,
  type WorkspaceColumnVisibility,
} from "@/lib/experimental-workspace-layout";
import { TutorWorkspacePlaceholder } from "./experimental-workspace";

/**
 * The columns of the experimental desktop workspace and the buttons that show or hide them. Only the desktop layout
 * with the setting on needs them, so the page loads this file when that layout is shown.
 */
interface WorkspaceVisibilityControlsProps {
  readonly visibility: WorkspaceColumnVisibility;
  readonly onColumnToggle: (column: WorkspaceColumn) => void;
}

function getWorkspaceColumnLabel(column: WorkspaceColumn) {
  switch (column) {
    case "code":
      return "Code";
    case "simulation":
      return "Simulation";
    case "tutor":
      return "Tutor";
  }
}

function getWorkspaceEmptyStateLabel(column: WorkspaceColumn) {
  switch (column) {
    case "code":
      return "Show code";
    case "simulation":
      return "Show simulation";
    case "tutor":
      return "Show Tutor";
  }
}

function getWorkspaceColumnIcon(column: WorkspaceColumn) {
  switch (column) {
    case "code":
      return Code2;
    case "simulation":
      return Monitor;
    case "tutor":
      return GraduationCap;
  }
}

function getWorkspaceColumnClassName(column: WorkspaceColumn): string {
  switch (column) {
    case "code":
      return "bg-background";
    case "simulation":
      return "border-l";
    case "tutor":
      return "border-l";
  }
}


export function WorkspaceVisibilityControls({
  visibility,
  onColumnToggle,
}: WorkspaceVisibilityControlsProps) {
  return (
    <div
      className="flex items-center gap-1"
      data-testid="experimental-workspace-controls"
      aria-label="Workspace-Ansichten"
    >
      {(["code", "simulation", "tutor"] as WorkspaceColumn[]).map((column) => {
        const label = getWorkspaceColumnLabel(column);
        const Icon = getWorkspaceColumnIcon(column);
        const action = visibility[column] ? "Hide" : "Show";
        const toggleLabel = `${action} ${label.toLowerCase()} workspace`;
        return (
          <ToolbarIconButton
            key={column}
            type="button"
            icon={<Icon className="h-4 w-4" aria-hidden="true" />}
            label={toggleLabel}
            pressed={visibility[column]}
            onClick={() => onColumnToggle(column)}
            data-testid={`workspace-toggle-${column}`}
          />
        );
      })}
    </div>
  );
}

interface ExperimentalWorkspaceProps {
  readonly visibleColumns: WorkspaceColumn[];
  readonly sizes: WorkspaceColumnSizes;
  readonly setColumnVisible: (column: WorkspaceColumn, value: boolean) => void;
  readonly restoreDefaultLayout: () => void;
  readonly setSizes: React.Dispatch<React.SetStateAction<WorkspaceColumnSizes>>;
  readonly codeColumn: React.ReactNode;
  readonly simulationColumn: React.ReactNode;
  readonly tutorColumn?: React.ReactNode;
}

export function ExperimentalWorkspace({
  visibleColumns,
  sizes,
  setColumnVisible,
  restoreDefaultLayout,
  setSizes,
  codeColumn,
  simulationColumn,
  tutorColumn,
}: ExperimentalWorkspaceProps) {
  const groupRef = useRef<ResizablePanelGroupHandle | null>(null);
  const visibleKey = useMemo(() => visibleColumns.join(","), [visibleColumns]);
  const resizePairs = useMemo(() => getWorkspaceResizePairs(visibleColumns), [visibleColumns]);

  // Runs when the set of columns changes, not when the user drags: it reads the sizes of that moment.
  const applyDefaultLayout = useEventCallback(() => {
    const group = groupRef.current;
    if (group?.getLayout().length !== visibleColumns.length) return;
    group.setLayout(getWorkspaceDefaultSizes(visibleColumns, sizes));
  });
  useEffect(() => {
    if (visibleKey === "") return;
    const timer = globalThis.setTimeout(applyDefaultLayout, 0);
    return () => globalThis.clearTimeout(timer);
  }, [visibleKey, applyDefaultLayout]);

  const columns: Record<WorkspaceColumn, React.ReactNode> = {
    code: codeColumn,
    simulation: simulationColumn,
    tutor: tutorColumn ?? <TutorWorkspacePlaceholder />,
  };

  return (
    <div className="flex h-full min-h-0 flex-col" data-testid="experimental-workspace">
      {visibleColumns.length === 0 ? (
        <div className="flex flex-1 items-center justify-center p-6" data-testid="workspace-empty-state">
          <div className="max-w-lg rounded-lg border border-dashed border-border p-8 text-center">
            <h2 className="text-lg font-semibold">No view open</h2>
            <p className="mt-2 text-ui-sm text-muted-foreground">
              Show at least one workspace area to continue.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {(["code", "simulation", "tutor"] as WorkspaceColumn[]).map((column) => (
                <Button
                  key={column}
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => setColumnVisible(column, true)}
                  data-testid={`workspace-empty-show-${column}`}
                >
                  {getWorkspaceEmptyStateLabel(column)}
                </Button>
              ))}
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={restoreDefaultLayout}
                data-testid="workspace-restore-default"
              >
                Restore default layout
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <ResizablePanelGroup
          ref={groupRef}
          direction="horizontal"
          className="min-h-0 flex-1 workspace-experimental-main-layout"
          id="experimental-main-layout"
          onLayout={(layout) => {
            setSizes((current) => {
              const next = { ...current };
              visibleColumns.forEach((column, index) => {
                const size = layout[index];
                if (typeof size === "number" && size > 0) next[column] = size;
              });
              return next;
            });
          }}
        >
          {visibleColumns.map((column, index) => (
            <React.Fragment key={column}>
              <ResizablePanel
                id={`experimental-${column}-panel`}
                data-testid={`workspace-column-${column}`}
                defaultSize={getWorkspaceDefaultSizes(visibleColumns, sizes)[index]}
                minSize={20}
                className={`workspace-experimental-${column}-panel min-w-0 ${getWorkspaceColumnClassName(column)}`}
              >
                {columns[column]}
              </ResizablePanel>
              {resizePairs[index] && (
                <ResizableHandle
                  withHandle
                  data-testid={`workspace-resizer-${resizePairs[index][0]}-${resizePairs[index][1]}`}
                  className="workspace-experimental-horizontal-handle transition-colors hover:after:bg-primary data-[state=dragging]:bg-primary data-[state=dragging]:after:bg-primary"
                />
              )}
            </React.Fragment>
          ))}
        </ResizablePanelGroup>
      )}
    </div>
  );
}
