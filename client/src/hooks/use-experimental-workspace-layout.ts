import { useCallback, useMemo, useState } from "react";
import {
  DEFAULT_WORKSPACE_COLUMN_SIZES,
  DEFAULT_WORKSPACE_COLUMN_VISIBILITY,
  getVisibleWorkspaceColumns,
  type WorkspaceColumn,
  type WorkspaceColumnSizes,
} from "@/lib/experimental-workspace-layout";
import {
  EXPERIMENTAL_WORKSPACE_LAYOUT_SETTING,
  readSetting,
  useSetting,
  WORKSPACE_COLUMNS_SETTING,
  writeSetting,
} from "@/lib/settings-store";

export function useExperimentalWorkspaceLayout() {
  const enabled = useSetting(EXPERIMENTAL_WORKSPACE_LAYOUT_SETTING);
  const visibility = useSetting(WORKSPACE_COLUMNS_SETTING);
  const [sizes, setSizes] = useState<WorkspaceColumnSizes>({
    ...DEFAULT_WORKSPACE_COLUMN_SIZES,
  });

  const setExperimentalEnabled = useCallback((value: boolean) => {
    writeSetting(EXPERIMENTAL_WORKSPACE_LAYOUT_SETTING, value);
  }, []);

  const setColumnVisible = useCallback((column: WorkspaceColumn, value: boolean) => {
    writeSetting(WORKSPACE_COLUMNS_SETTING, { ...readSetting(WORKSPACE_COLUMNS_SETTING), [column]: value });
  }, []);

  const restoreDefaultLayout = useCallback(() => {
    writeSetting(WORKSPACE_COLUMNS_SETTING, { ...DEFAULT_WORKSPACE_COLUMN_VISIBILITY });
  }, []);

  const visibleColumns = useMemo(() => getVisibleWorkspaceColumns(visibility), [visibility]);

  return {
    enabled,
    setExperimentalEnabled,
    visibility,
    setColumnVisible,
    restoreDefaultLayout,
    visibleColumns,
    sizes,
    setSizes,
  };
}
