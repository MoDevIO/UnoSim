import { useState, useRef, useEffect, useCallback } from "react";
import {
  X,
  MoreVertical,
  Wand2,
  Pen,
  Trash2,
  Plus,
  Download,
  Upload,
  FileCode2,
  Code2,
  Library,
  Workflow,
  FilePlus2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useToast } from "@/hooks/use-toast";
import { readSelectedFiles } from "@/lib/selected-sketch-files";
import { createNewSketch } from "@/lib/new-sketch";
import { TabBar } from "@/components/ui/tab-bar";
import { AppTab, AppTabClose, AppTabMain } from "@/components/ui/app-tab";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { UnifiedScrollArea } from "@/components/ui/unified-scroll-area";
import { FILE_TYPE_CLASS } from "@/lib/data-colors";

interface Tab {
  id: string;
  name: string;
  path?: string;
  content: string;
}

interface SketchTabsProps {
  readonly tabs: Tab[];
  readonly activeTabId: string | null;
  readonly modifiedTabId: string | null;
  readonly onTabClick: (tabId: string) => void;
  readonly onTabClose: (tabId: string) => void;
  readonly onTabRename: (tabId: string, newName: string) => void;
  readonly onTabAdd: () => void;
  readonly onFilesLoaded?: (
    files: Array<{ name: string; path?: string; content: string }>,
    replaceAll: boolean,
  ) => void;
  readonly onFormatCode?: () => void;
  readonly onDownloadAllFiles?: () => void;
  readonly examplesMenu?: React.ReactNode;
  /** "Libraries (n)" in the options menu: n counts the direct selection (SSOT Libraries §5.1). */
  readonly librariesCount?: number;
  readonly onOpenLibraries?: () => void;
  /** Opens the activity diagram of the project; the button is shown only with this handler. */
  readonly onShowActivityDiagram?: () => void;
  readonly activityDiagramDisabled?: boolean;
  readonly loadFilesTriggerRef?: React.RefObject<(() => void) | null>;
  readonly renameTriggerRef?: React.RefObject<(() => void) | null>;
  /** Set to "New Sketch" here, so the main menu and the shortcut ask the same question as the options menu. */
  readonly newSketchTriggerRef?: React.RefObject<(() => void) | null>;
  /** False while replacing the open files loses nothing (the untouched start sketch): a sketch then opens without asking. */
  readonly confirmReplace?: boolean;
}

interface ReplaceNotice {
  readonly title: string;
  readonly description: string;
}

function getDisplayFileName(path: string): string {
  return path.split(/[\\/]/).pop() || path;
}

interface SketchOptionsMenuProps {
  /** Entries without a handler are not shown; New File, Load Files and Save All Files always are. */
  readonly onNewSketch?: () => void;
  readonly onNewFile: () => void;
  readonly onFormatCode?: () => void;
  readonly onRename?: () => void;
  readonly onDelete?: () => void;
  readonly onLoadFiles: () => void;
  readonly onDownloadAllFiles?: () => void;
  readonly librariesCount?: number;
  readonly onOpenLibraries?: () => void;
}

function SketchOptionsMenu({
  onNewSketch,
  onNewFile,
  onFormatCode,
  onRename,
  onDelete,
  onLoadFiles,
  onDownloadAllFiles,
  librariesCount,
  onOpenLibraries,
}: SketchOptionsMenuProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          title="Options"
        >
          <MoreVertical className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        {onNewSketch && (
          <DropdownMenuItem onClick={onNewSketch}>
            <FilePlus2 className="h-4 w-4 mr-2" />
            New Sketch
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onClick={onNewFile}>
          <Plus className="h-4 w-4 mr-2" />
          New File
        </DropdownMenuItem>
        {onFormatCode && (
          <DropdownMenuItem onClick={onFormatCode}>
            <Wand2 className="h-4 w-4 mr-2" />
            Format Code
          </DropdownMenuItem>
        )}
        {onRename && (
          <DropdownMenuItem onClick={onRename}>
            <Pen className="h-4 w-4 mr-2" />
            Rename
          </DropdownMenuItem>
        )}
        {onDelete && (
          <DropdownMenuItem onClick={onDelete}>
            <Trash2 className="h-4 w-4 mr-2" />
            Delete File
          </DropdownMenuItem>
        )}
        <DropdownMenuSeparator />
        <DropdownMenuItem onClick={onLoadFiles}>
          <Upload className="h-4 w-4 mr-2" />
          Load Files
        </DropdownMenuItem>
        <DropdownMenuItem onClick={onDownloadAllFiles}>
          <Download className="h-4 w-4 mr-2" />
          Save All Files
        </DropdownMenuItem>
        {onOpenLibraries && (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onOpenLibraries}>
              <Library className="h-4 w-4 mr-2" />
              Libraries ({librariesCount ?? 0})
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

interface ReplaceSketchDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly files: ReadonlyArray<{ name: string }> | null;
  readonly onAddHeadersOnly: () => void;
  readonly onReplace: () => void;
}

/** Asks before the selected files replace the sketch; adding only the headers is offered when there are any. */
function ReplaceSketchDialog({ open, onOpenChange, files, onAddHeadersOnly, onReplace }: ReplaceSketchDialogProps) {
  const sketchName = files?.find((f) => f.name.endsWith(".ino"))?.name;
  const headerNames = (files ?? [])
    .filter((f) => f.name.endsWith(".h"))
    .map((f) => f.name);

  return (
    <AlertDialog
      open={open}
      onOpenChange={onOpenChange}
    >
      <AlertDialogContent className="sm:max-w-xl">
        <AlertDialogHeader>
          <AlertDialogTitle>Replace current sketch?</AlertDialogTitle>
          <AlertDialogDescription>
            <span className="font-mono text-foreground">{sketchName}</span>{" "}
            replaces all open files of the current sketch.
          </AlertDialogDescription>
          {headerNames.length > 0 && (
            <p className="text-ui-sm text-muted-foreground">
              You can instead add only the header{" "}
              {headerNames.length === 1 ? "file " : "files "}
              <span className="font-mono text-foreground">{headerNames.join(", ")}</span>{" "}
              to the current sketch.
            </p>
          )}
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          {headerNames.length > 0 && (
            <AlertDialogAction variant="secondary" onClick={onAddHeadersOnly}>
              Add headers only
            </AlertDialogAction>
          )}
          <AlertDialogAction onClick={onReplace}>
            Replace sketch
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}

export function SketchTabs({
  tabs,
  activeTabId,
  modifiedTabId,
  onTabClick,
  onTabClose,
  onTabRename,
  onTabAdd,
  onFilesLoaded,
  onFormatCode,
  onDownloadAllFiles,
  examplesMenu,
  librariesCount,
  onOpenLibraries,
  onShowActivityDiagram,
  activityDiagramDisabled,
  loadFilesTriggerRef,
  renameTriggerRef,
  newSketchTriggerRef,
  confirmReplace = true,
}: SketchTabsProps) {
  const { toast } = useToast();
  const [renamingTabId, setRenamingTabId] = useState<string | null>(null);
  const [newName, setNewName] = useState("");
  const [isRenameDialogOpen, setIsRenameDialogOpen] = useState(false);
  const [deleteConfirmTabId, setDeleteConfirmTabId] = useState<string | null>(
    null,
  );
  const [isReplaceConfirmOpen, setIsReplaceConfirmOpen] = useState(false);
  const [pendingFilesToLoad, setPendingFilesToLoad] = useState<Array<{
    name: string;
    content: string;
  }> | null>(null);
  // What the toast says once the pending files have replaced the sketch; null means files were loaded.
  const [pendingNotice, setPendingNotice] = useState<ReplaceNotice | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Focus and select text in input when renaming starts
    if (renamingTabId && inputRef.current) {
      inputRef.current.focus();
      inputRef.current.select();
    }
  }, [renamingTabId]);

  const handleRenameStart = (tabId: string, currentName: string) => {
    setRenamingTabId(tabId);
    // Remove file extension for display
    const nameWithoutExtension = currentName.slice(
      0,
      Math.max(0, currentName.lastIndexOf(".")),
    );
    setNewName(nameWithoutExtension);
  };

  const handleRenameStartDialog = useCallback(
    (tabId: string, currentName: string) => {
      setRenamingTabId(tabId);
      // Remove file extension for display
      const nameWithoutExtension = currentName.slice(
        0,
        Math.max(0, currentName.lastIndexOf(".")),
      );
      setNewName(nameWithoutExtension);
      setIsRenameDialogOpen(true);
    },
    [],
  );

  const openRenameDialog = useCallback(() => {
    if (!activeTabId) {
      toast({
        title: "No file selected",
        description: "Open a file/tab first to rename.",
      });
      return;
    }
    const activeTab = tabs.find((tab) => tab.id === activeTabId);
    if (activeTab) handleRenameStartDialog(activeTabId, activeTab.name);
  }, [activeTabId, handleRenameStartDialog, tabs, toast]);

  useEffect(() => {
    if (loadFilesTriggerRef) {
      loadFilesTriggerRef.current = () => fileInputRef.current?.click();
    }
    if (renameTriggerRef) renameTriggerRef.current = openRenameDialog;
    return () => {
      if (loadFilesTriggerRef) loadFilesTriggerRef.current = null;
      if (renameTriggerRef) renameTriggerRef.current = null;
    };
  }, [loadFilesTriggerRef, openRenameDialog, renameTriggerRef]);

  const handleRenameCommand = () => {
    if (renameTriggerRef?.current) {
      renameTriggerRef.current();
    } else {
      openRenameDialog();
    }
  };

  const handleRenameSave = () => {
    if (newName.trim() && renamingTabId) {
      const currentTab = tabs.find((t) => t.id === renamingTabId);
      if (currentTab) {
        // Extract the file extension
        const extension = currentTab.name.slice(
          Math.max(0, currentTab.name.lastIndexOf(".")),
        );
        // Remove extension from new name if user included it
        let baseName = newName.trim();
        if (baseName.endsWith(extension)) {
          baseName = baseName.slice(0, Math.max(0, baseName.length - extension.length));
        }
        // Combine base name with original extension
        const finalName = baseName + extension;
        onTabRename(renamingTabId, finalName);
      }
      setIsRenameDialogOpen(false);
    }
    setRenamingTabId(null);
    setNewName("");
  };

  const handleRenameCancel = () => {
    setIsRenameDialogOpen(false);
    setRenamingTabId(null);
    setNewName("");
  };

  const handleDeleteConfirm = () => {
    if (deleteConfirmTabId) {
      onTabClose(deleteConfirmTabId);
      setDeleteConfirmTabId(null);
    }
  };

  const replaceSketch = useCallback(
    (files: Array<{ name: string; path?: string; content: string }>, notice?: ReplaceNotice | null) => {
      if (!onFilesLoaded) return;
      onFilesLoaded(files, true); // true = replace all
      toast(notice ?? {
        title: "Sketch replaced",
        description: `${files.length} file(s) loaded`,
      });
    },
    [onFilesLoaded, toast],
  );

  // "New Sketch" opens the empty IDE sketch like a loaded .ino file: ask first, unless nothing would be lost.
  const startNewSketch = useCallback(() => {
    const sketch = createNewSketch(new Date(), tabs.map((tab) => tab.name));
    const notice: ReplaceNotice = { title: "New sketch created", description: sketch.name };
    if (!confirmReplace) {
      replaceSketch([sketch], notice);
      return;
    }
    setPendingFilesToLoad([sketch]);
    setPendingNotice(notice);
    setIsReplaceConfirmOpen(true);
  }, [confirmReplace, replaceSketch, tabs]);

  useEffect(() => {
    if (!newSketchTriggerRef) return;
    newSketchTriggerRef.current = startNewSketch;
    return () => {
      newSketchTriggerRef.current = null;
    };
  }, [newSketchTriggerRef, startNewSketch]);

  // An .ino file replaces the sketch: ask first, unless nothing would be lost.
  const openSketch = (files: Array<{ name: string; path?: string; content: string }>) => {
    if (!confirmReplace) {
      replaceSketch(files);
      return;
    }
    setPendingFilesToLoad(files);
    setPendingNotice(null);
    setIsReplaceConfirmOpen(true);
  };

  // Only .h files: added to the open sketch directly.
  const addHeaders = (files: Array<{ name: string; path?: string; content: string }>) => {
    onFilesLoaded?.(files, false); // false = don't replace all
    toast({
      title: "Header files loaded",
      description: `${files.length} header file(s) added`,
    });
  };

  const handleFileUpload = async (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const selected = Array.from(event.target.files ?? []);
    if (selected.length === 0) return;

    try {
      const result = await readSelectedFiles(selected);
      if (result.status === "error") {
        toast({ title: result.title, description: result.description, variant: "destructive" });
      } else {
        if (result.files.some((file) => file.name.endsWith(".ino"))) openSketch(result.files);
        else addHeaders(result.files);
        if (result.skipped > 0) {
          toast({
            title: "Some files were skipped",
            description: `${result.skipped} file(s) in the ZIP are not .ino or .h files and were not loaded.`,
          });
        }
      }
    } catch (error) {
      toast({
        title: "Error Loading",
        description: error instanceof Error ? error.message : "Unknown error",
        variant: "destructive",
      });
    }

    // Reset file input
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const handleReplaceConfirmYes = () => {
    if (pendingFilesToLoad) replaceSketch(pendingFilesToLoad, pendingNotice);
    setIsReplaceConfirmOpen(false);
    setPendingFilesToLoad(null);
    setPendingNotice(null);
  };

  const handleReplaceOpenChange = (open: boolean) => {
    setIsReplaceConfirmOpen(open);
    if (!open) {
      setPendingFilesToLoad(null);
      setPendingNotice(null);
    }
  };

  // Keeps the current sketch and adds only the selected header files; offered only when there are any.
  const handleAddHeadersOnly = () => {
    const hFiles = (pendingFilesToLoad ?? []).filter((f) => f.name.endsWith(".h"));
    if (hFiles.length > 0 && onFilesLoaded) {
      onFilesLoaded(hFiles, false); // false = don't replace all
      toast({
        title: "Header files loaded",
        description: `${hFiles.length} header file(s) added`,
      });
    }
    setIsReplaceConfirmOpen(false);
    setPendingFilesToLoad(null);
  };

  return (
    <TabBar
      className="relative flex items-center unified-tab-bar--panel border-b px-0"
      style={{ height: "var(--ui-header-height)" }}
    >
      {/* Tabs container with overflow */}
      <UnifiedScrollArea
        orientation="horizontal"
        className="flex-1 h-full"
        viewportClassName="flex items-center overflow-y-hidden"
        viewportProps={{ style: { scrollBehavior: "smooth", touchAction: "pan-x" } }}
      >
        {tabs.map((tab) => (
          <AppTab
            key={tab.id}
            active={activeTabId === tab.id}
            style={{
              maxWidth: "200px",
            }}
          >
            {renamingTabId === tab.id ? (
              <div className="px-3 flex items-center" style={{ height: "var(--ui-header-height)" }}>
                <Input
                  ref={inputRef}
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  onKeyDown={(e) => {
                    e.stopPropagation();
                    if (e.key === "Enter") {
                      handleRenameSave();
                    } else if (e.key === "Escape") {
                      handleRenameCancel();
                    }
                  }}
                  onBlur={handleRenameSave}
                  className="ui-type-tab w-24 px-2 py-1"
                  style={{
                    height: "var(--ui-button-height)",
                  }}
                />
              </div>
            ) : (
              <>
                <AppTabMain
                  style={{
                    flex: "1",
                    minWidth: "0",
                  }}
                  onClick={() => onTabClick(tab.id)}
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onTabClick(tab.id);
                    } else if (e.key === "F2") {
                      e.preventDefault();
                      handleRenameStart(tab.id, tab.name);
                    }
                  }}
                  onDoubleClick={() => handleRenameStart(tab.id, tab.name)}
                  aria-label={`${getDisplayFileName(tab.name)}${modifiedTabId === tab.id ? ", modified" : ""}`}
                  title={`${getDisplayFileName(tab.name)}${modifiedTabId === tab.id ? ", modified" : ""}`}
                >
                  {getDisplayFileName(tab.name).toLowerCase().endsWith(".ino") ? (
                    <Code2 className={`h-3 w-3 shrink-0 ${FILE_TYPE_CLASS.sketch}`} strokeWidth={2} />
                  ) : (
                    <FileCode2 className={`h-3 w-3 shrink-0 ${FILE_TYPE_CLASS.header}`} strokeWidth={2} />
                  )}
                  <span
                    className="whitespace-nowrap overflow-hidden text-ellipsis"
                    style={{
                      height: "var(--ui-button-height)",
                      display: "flex",
                      alignItems: "center",
                      minWidth: "0",
                      flex: "1",
                    }}
                  >
                    {getDisplayFileName(tab.name)}
                    {modifiedTabId === tab.id && <span className="ml-1 shrink-0">•</span>}
                  </span>
                </AppTabMain>
                {tabs[0]?.id !== tab.id && (
                  <AppTabClose
                    onClick={(e) => {
                      e.stopPropagation();
                      setDeleteConfirmTabId(tab.id);
                    }}
                    title="Close file"
                  >
                    <X className="h-3 w-3" />
                  </AppTabClose>
                )}
              </>
            )}
          </AppTab>
        ))}

        {/* Context Menu Button */}
        <div className="flex items-center px-2 shrink-0">
          <SketchOptionsMenu
            onNewSketch={onFilesLoaded && startNewSketch}
            onNewFile={onTabAdd}
            onFormatCode={onFormatCode}
            onRename={activeTabId ? handleRenameCommand : undefined}
            onDelete={activeTabId && tabs[0]?.id !== activeTabId ? () => setDeleteConfirmTabId(activeTabId) : undefined}
            onLoadFiles={() => fileInputRef.current?.click()}
            onDownloadAllFiles={onDownloadAllFiles}
            librariesCount={librariesCount}
            onOpenLibraries={onOpenLibraries}
          />
        </div>

        {/* Hidden file input */}
        <input
          ref={fileInputRef}
          type="file"
          multiple
          accept=".ino,.h,.zip"
          onChange={handleFileUpload}
          className="hidden"
        />

        {/* Tools - Right-aligned: activity diagram, then examples */}
        <div className="ml-auto flex items-center gap-2 px-2 shrink-0">
          {onShowActivityDiagram && (
            <Button
              variant="outline"
              size="icon"
              aria-label="Activity diagram"
              title="Activity diagram (UML)"
              data-testid="button-activity-diagram"
              disabled={activityDiagramDisabled}
              onClick={onShowActivityDiagram}
            >
              <Workflow className="h-4 w-4" />
            </Button>
          )}
          {examplesMenu}
        </div>
      </UnifiedScrollArea>

      {/* Delete Confirmation Dialog */}
      <AlertDialog
        open={deleteConfirmTabId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteConfirmTabId(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete File?</AlertDialogTitle>
            <AlertDialogDescription>
              Are you sure you want to delete "
              {tabs.find((t) => t.id === deleteConfirmTabId)?.name}"? This
              action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={handleDeleteConfirm}
              variant="secondary"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Rename Dialog */}
      <Dialog open={isRenameDialogOpen} onOpenChange={setIsRenameDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Rename File</DialogTitle>
          </DialogHeader>
          <Input
            autoFocus
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                handleRenameSave();
              } else if (e.key === "Escape") {
                handleRenameCancel();
              }
            }}
            placeholder="Enter new name..."
          />
          <DialogFooter>
            <Button variant="outline" onClick={handleRenameCancel}>
              Cancel
            </Button>
            <Button onClick={handleRenameSave}>Rename</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Replace Sketch Confirmation Dialog */}
      <ReplaceSketchDialog
        open={isReplaceConfirmOpen}
        onOpenChange={handleReplaceOpenChange}
        files={pendingFilesToLoad}
        onAddHeadersOnly={handleAddHeadersOnly}
        onReplace={handleReplaceConfirmYes}
      />
    </TabBar>
  );
}
