import { useState, useEffect, useRef, useCallback } from "react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Button } from "@/components/ui/button";
import { BookOpen, ChevronRight } from "lucide-react";
import type { BoardId } from "@shared/boards";
import { getActiveBoard } from "@/lib/active-board";
import { storeBoardPreference } from "@/lib/runtime/board-selection";
import { loadRuntimeConfig } from "@/lib/runtime/runtime-config";
import { type ExampleBoardPrompt, exampleBoardPrompt } from "@/lib/example-board";
import { ExampleBoardPromptDialog } from "@/components/features/example-board-prompt";
import { useToast } from "@/hooks/use-toast";
import {
  refreshExternalExamplesCatalog,
  loadBuiltInExamplesCatalog,
  setActiveExternalExampleContext,
  useExternalExamples,
} from "@/lib/external-examples";
import { getServerCapabilities, type ServerCapabilities } from "@/lib/server-capabilities";
import { type LibraryRequirement, projectLibrariesSchema } from "@shared/library-requirements";
import { BUILTIN_LIBRARY_EXAMPLES_CATEGORY } from "@shared/examples";
import { Logger } from "@shared/logger";

const logger = new Logger("ExamplesMenu");

interface Example {
  id: string;
  title: string;
  category: string;
  board?: BoardId;
  source: "builtin" | "external";
  files: Array<{ name: string; path: string }>;
  repository?: string;
  ref?: string;
  revision?: string;
}

interface CatalogGroup {
  items: Example[];
  loading: boolean;
  error: boolean;
  loaded: boolean;
}

const emptyGroup = (): CatalogGroup => ({ items: [], loading: false, error: false, loaded: false });

interface ExampleDetail {
  files: Array<{ name: string; path?: string; content: string }>;
  /** Direct library requirements of the example (SSOT Libraries §8.2). */
  libraries?: LibraryRequirement[];
}

export interface ExamplesMenuProps {
  readonly onLoadExample: (
    files: Array<{ name: string; path?: string; content: string }>,
    title: string,
  ) => void;
  /** The library selection of a loaded example, called right after `onLoadExample`; empty when it has none. */
  readonly onExampleLibraries?: (libraries: LibraryRequirement[]) => void;
  /** Marks the project before a load; the returned check is false once the project changed, and the example is dropped. */
  readonly onBeginExampleLoad?: () => () => boolean;
  readonly capabilities?: ServerCapabilities;
}

export function ExamplesMenuPanel({
  initiallyOpen = false,
  onLoadExample,
  onExampleLibraries,
  onBeginExampleLoad,
  capabilities = getServerCapabilities(true),
}: ExamplesMenuProps & { readonly initiallyOpen?: boolean }) {
  const [groups, setGroups] = useState<Record<ExampleSource, CatalogGroup>>({ builtin: emptyGroup(), external: emptyGroup() });
  const examples = [...groups.builtin.items, ...groups.external.items];
  const [loadingExampleId, setLoadingExampleId] = useState<string | null>(null);
  const [open, setOpen] = useState(initiallyOpen);
  const [boardQuestion, setBoardQuestion] = useState<{ example: Example; prompt: ExampleBoardPrompt } | undefined>();
  const [keyboardNavActive, setKeyboardNavActive] = useState(false);
  const focusedIndexRef = useRef<number>(-1);
  const { toast } = useToast();
  const { override } = useExternalExamples();
  const selectionRef = useRef(override);
  selectionRef.current = override;
  const loadGeneration = useRef(0);
  const capabilitiesRef = useRef(capabilities);
  const controllers = useRef<Partial<Record<ExampleSource, AbortController>>>({});
  capabilitiesRef.current = capabilities;

  const loadGroup = useCallback(async (source: ExampleSource) => {
    if (!capabilitiesRef.current.canUseServerExamples) return;
    controllers.current[source]?.abort();
    const controller = new AbortController();
    controllers.current[source] = controller;
    const generation = loadGeneration.current;
    const isCurrent = () => !controller.signal.aborted && generation === loadGeneration.current
      && capabilitiesRef.current.canUseServerExamples;
    setGroups(current => ({ ...current, [source]: { ...emptyGroup(), loading: true } }));
    try {
      const payload = await (source === "builtin"
        ? loadBuiltInExamplesCatalog(controller.signal)
        : refreshExternalExamplesCatalog(controller.signal));
      if (!isCurrent()) return;
      const items = payload.examples.filter(example => example.source === source).map(example => ({
        ...example,
        ...(source === "external" && payload.source.mode === "repository-ref" ? {
          repository: payload.source.repository!, ref: payload.source.ref!, revision: payload.source.revision!,
        } : {}),
      }));
      setGroups(current => ({ ...current, [source]: { items, loading: false, error: false, loaded: true } }));
    } catch {
      // Our own cancellation is handled by isCurrent; another shared-catalog consumer
      // may cancel its transport while this menu is still open, which needs Retry.
      if (!isCurrent()) return;
      setGroups(current => ({ ...current, [source]: { ...emptyGroup(), error: true } }));
    }
  }, []);

  useEffect(() => {
    if (!open || !capabilitiesRef.current.canUseServerExamples) return;
    ++loadGeneration.current;
    void loadGroup("builtin");
    void loadGroup("external");
    // The same object loadGroup fills in; the cleanup aborts what is in flight then.
    const inFlight = controllers.current;
    return () => {
      inFlight.builtin?.abort();
      inFlight.external?.abort();
    };
  }, [open, override, loadGroup]);

  // Global shortcut Meta+E to toggle examples menu
  useEffect(() => {
    const isMac = /Mac|Macintosh/.test(navigator.userAgent);
    const onKey = (e: KeyboardEvent) => {
      const isExamplesKey =
        (isMac ? e.metaKey : e.ctrlKey) && !e.shiftKey && e.code === "KeyE";
      if (isExamplesKey) {
        // Prevent other handlers (Monaco, browser) from acting on this shortcut
        e.preventDefault();
        e.stopPropagation();
        try {
          e.stopImmediatePropagation();
        } catch {}
        if (!capabilitiesRef.current.canUseServerExamples) return;
        setOpen((v) => !v);
      }
    };
    document.addEventListener("keydown", onKey, { capture: true });
    return () =>
      document.removeEventListener("keydown", onKey, { capture: true });
  }, []);

  // Keyboard navigation when menu open: arrow keys + enter
  useEffect(() => {
    if (!open) {
      focusedIndexRef.current = -1;
      setKeyboardNavActive(false);
      return;
    }

    const getVisibleItems = () => {
      const all = Array.from<HTMLElement>(
        document.querySelectorAll<HTMLElement>(
          '[data-role="example-source"], [data-role="example-folder"], [data-role="example-item"], [data-role="example-retry"]',
        ),
      );
      return all.filter(
        (el) =>
          !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length),
      );
    };

    const clearHighlight = () => {
      // Clear from all items including those not currently visible
      const allItems = document.querySelectorAll<HTMLElement>(
        '[data-role="example-source"], [data-role="example-folder"], [data-role="example-item"], [data-role="example-retry"]',
      );
      allItems.forEach((it) => {
        it.classList.remove(
          "bg-accent",
          "text-accent-foreground",
          "rounded-sm",
        );
        it.dataset.keyboardFocused = "false";
      });
    };

    const highlightItem = (items: HTMLElement[], idx: number) => {
      clearHighlight();
      setKeyboardNavActive(true);
      if (items[idx]) {
        items[idx].classList.add(
          "bg-accent",
          "text-accent-foreground",
          "rounded-sm",
        );
        items[idx].dataset.keyboardFocused = "true";
        items[idx].focus();
      }
    };

    // Handle mouse movement - clear keyboard highlight and re-enable hover
    const onMouseMove = (e: MouseEvent) => {
      const target = (e.target as HTMLElement).closest<HTMLElement>(
        '[data-role="example-source"], [data-role="example-folder"], [data-role="example-item"], [data-role="example-retry"]',
      );
      if (target?.dataset.keyboardFocused === "true") {
        clearHighlight();
        focusedIndexRef.current = -1;
      }
      // Re-enable hover effects when mouse moves
      setKeyboardNavActive(false);
    };

    // Auto-focus the first visible item when menu opens — defer until the
    // DropdownMenuContent has mounted and laid out (RAF).
    const focusFirstVisible = () => {
      const visible = getVisibleItems();
      if (visible.length > 0) {
        focusedIndexRef.current = 0;
        highlightItem(visible, 0);
        return true;
      }
      return false;
    };

    // Try twice with RAF to allow Radix to mount content into the portal.
    requestAnimationFrame(() => {
      if (!focusFirstVisible()) {
        requestAnimationFrame(() => focusFirstVisible());
      }
    });

    const onKey = (e: KeyboardEvent) => {
      const items = getVisibleItems();
      if (items.length === 0) return;

      if (e.key === "ArrowDown") {
        e.preventDefault();
        e.stopPropagation();
        const i = focusedIndexRef.current;
        const next = i + 1 >= items.length ? 0 : i + 1;
        focusedIndexRef.current = next;
        highlightItem(items, next);
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        e.stopPropagation();
        const i = focusedIndexRef.current;
        const next = i - 1 < 0 ? items.length - 1 : i - 1;
        focusedIndexRef.current = next;
        highlightItem(items, next);
      } else if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        const idx = Math.max(0, focusedIndexRef.current);
        items[idx]?.click();
      } else if (e.key === "Escape") {
        setOpen(false);
      }
    };

    // Add mouse move listener
    globalThis.addEventListener("mousemove", onMouseMove);
    globalThis.addEventListener("keydown", onKey, { capture: true });
    return () => {
      globalThis.removeEventListener("mousemove", onMouseMove);
      globalThis.removeEventListener("keydown", onKey, { capture: true });
      clearHighlight();
    };
  }, [open]);

  const handleLoadExample = async (example: Example, boardConfirmed = false) => {
    const selection = selectionRef.current;
    if (!capabilitiesRef.current.canUseServerExamples) return;
    if (loadingExampleId) return;
    // An example for another board asks first: switch the board, load anyway, or cancel (plan P4.6).
    if (!boardConfirmed && example.board && example.board !== getActiveBoard()) {
      const { boards } = await loadRuntimeConfig();
      if (selection !== selectionRef.current) return;
      const prompt = exampleBoardPrompt(example.board, boards.find((board) => board.id === getActiveBoard()), boards);
      if (prompt) {
        setBoardQuestion({ example, prompt });
        return;
      }
    }
    setLoadingExampleId(example.id);
    try {
      const unchanged = onBeginExampleLoad?.() ?? (() => true);
      const detail = await loadExampleDetail(example);
      if (!capabilitiesRef.current.canUseServerExamples || selection !== selectionRef.current) return;
      if (!unchanged()) {
        toast({ title: "Example not loaded: edit kept" });
        return;
      }
      const displayName = getExampleDisplayName(example);
      setActiveExternalExampleContext(example.source === "external" && example.repository && example.ref && example.revision
        ? { repository: example.repository, ref: example.ref, revision: example.revision, exampleId: example.id }
        : null);
      onLoadExample(detail.files, displayName);
      onExampleLibraries?.(detail.libraries ?? []);
      toast({
        title: "Example Loaded",
        description: `${displayName} has been loaded into the editor`,
      });

      setOpen(false);
    } catch (error) {
      if (selection !== selectionRef.current) return;
      logger.error(`Failed to load example ${example.id}: ${String(error)}`);
      toast({
        title: "Failed to Load Example",
        description: "Could not load the selected example",
        variant: "destructive",
      });
    } finally {
      setLoadingExampleId(null);
    }
  };

  const answerBoardQuestion = (action: "switch" | "anyway" | "cancel") => {
    const question = boardQuestion;
    setBoardQuestion(undefined);
    if (!question || action === "cancel") return;
    if (action === "switch") storeBoardPreference(question.prompt.exampleBoard);
    void handleLoadExample(question.example, true);
  };

  return (
    <>
    <ExampleBoardPromptDialog
      prompt={boardQuestion?.prompt}
      onSwitch={() => answerBoardQuestion("switch")}
      onLoadAnyway={() => answerBoardQuestion("anyway")}
      onCancel={() => answerBoardQuestion("cancel")}
    />
    <DropdownMenu open={open} onOpenChange={(v) => setOpen(!!v)}>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="icon"
          aria-label="Examples"
          title={capabilities.canUseServerExamples ? "Examples (Cmd/Ctrl+E)" : "Server connection required"}
          disabled={!capabilities.canUseServerExamples}
        >
          <BookOpen className="h-4 w-4" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-72 max-w-[calc(100vw-1rem)] overflow-y-auto p-0"
        style={{
          maxHeight:
            "calc(var(--radix-dropdown-menu-content-available-height) - 10px)",
        }}
        data-keyboard-nav={keyboardNavActive}
      >
        {!capabilities.canUseServerExamples && (
          <output className="px-2 py-1.5 ui-type-menu-item text-muted-foreground" aria-live="polite">
            Server connection required
          </output>
        )}
        <div className="px-2 py-1.5">
          <div className="ui-type-menu-title font-semibold mb-1">
            Load Example
          </div>
        </div>
        <div className="border-t" />

        {(["builtin", "external"] as const).map(source => (
          <div key={source}>
            {groups[source].loading && (
              <output className="block px-2 py-1.5 ui-type-menu-item text-muted-foreground">
                Loading {source === "builtin" ? "built-in" : "external"} examples...
              </output>
            )}
            {groups[source].error && (
              <div className="px-2 py-1.5 ui-type-menu-item text-muted-foreground">
                <output className="block">{source === "builtin" ? "Built-in" : "External"} examples are currently unavailable.
                  {source === "external" && groups.builtin.items.length > 0 ? " Built-in examples are still available." : ""}
                </output>
                <Button variant="ghost" size="sm" data-role="example-retry" onClick={() => void loadGroup(source)}>Retry</Button>
              </div>
            )}
          </div>
        ))}
        {examples.length === 0 && groups.builtin.loaded && groups.external.loaded && (
          <div className="px-2 py-1.5 ui-type-menu-item text-muted-foreground">No examples available</div>
        )}
        {examples.length > 0 && (
          <ExamplesTree examples={examples} onLoadExample={handleLoadExample} canUseServerExamples={capabilities.canUseServerExamples} />
        )}
      </DropdownMenuContent>
    </DropdownMenu>
    </>
  );
}

interface ExamplesTreeProps {
  readonly examples: Example[];
  readonly onLoadExample: (example: Example) => void;
  readonly canUseServerExamples: boolean;
}

type ExampleSource = Example["source"];

function groupExamplesBySource(
  items: Example[],
): Record<ExampleSource, Example[]> {
  const grouped: Record<ExampleSource, Example[]> = {
    builtin: [],
    external: [],
  };
  items.forEach((item) => {
    grouped[item.source].push(item);
  });
  return grouped;
}

function groupExamplesByCategory(items: Example[]): Record<string, Example[]> {
  const grouped: Record<string, Example[]> = {};
  items.forEach((item) => {
    const category = item.category || "Other";
    if (!grouped[category]) grouped[category] = [];
    grouped[category].push(item);
  });
  return grouped;
}

function getExampleDisplayName(example: Example): string {
  if (example.source !== "builtin") return example.title;
  return (
    example.files.find((file) => file.name.toLowerCase().endsWith(".ino"))
      ?.name ?? example.title
  );
}

async function loadExampleDetail(example: Example): Promise<ExampleDetail> {
  let query = "";
  if (example.source === "external") {
    if (!example.repository || !example.revision) {
      throw new Error("Example catalog has no revision context");
    }
    query = `?repository=${encodeURIComponent(example.repository)}&revision=${encodeURIComponent(example.revision)}`;
  }
  const response = await fetch(`/api/examples/${encodeURIComponent(example.id)}${query}`);
  if (!response.ok) throw new Error("Failed to fetch example");
  const detail = (await response.json()) as ExampleDetail;
  if (!Array.isArray(detail.files) || detail.files.length === 0) {
    throw new Error("Example contains no files");
  }
  // Invalid requirements load nothing instead of a sketch without its libraries.
  if (detail.libraries !== undefined && !projectLibrariesSchema.safeParse(detail.libraries).success) {
    throw new Error("Example has invalid library requirements");
  }
  return detail;
}

interface ExampleItemProps {
  readonly example: Example;
  readonly onLoadExample: (example: Example) => void;
  readonly canUseServerExamples: boolean;
  readonly compact?: boolean;
}

function ExampleItem({
  example,
  onLoadExample,
  canUseServerExamples,
  compact = false,
}: ExampleItemProps) {
  return (
    <Button
      variant="ghost"
      size="sm"
      onClick={() => onLoadExample(example)}
      disabled={!canUseServerExamples}
      data-role="example-item"
      tabIndex={0}
      className={
        compact
          ? "ui-type-menu-item w-full h-7 min-h-7 px-4 py-1 text-left flex items-center justify-start gap-2 focus:outline-hidden focus:ring-0 focus-visible:outline-hidden focus-visible:ring-0 [*[data-keyboard-nav='true']_&]:hover:bg-transparent [*[data-keyboard-nav='true']_&]:hover:text-current"
          : "ui-type-menu-item w-full px-8 py-1 text-left flex items-center justify-start gap-2 focus:outline-hidden focus:ring-0 focus-visible:outline-hidden focus-visible:ring-0 [*[data-keyboard-nav='true']_&]:hover:bg-transparent [*[data-keyboard-nav='true']_&]:hover:text-current"
      }
      title={getExampleDisplayName(example)}
    >
      <span
        className={
          compact
            ? "flex h-4 w-4 shrink-0 items-center justify-center text-muted-foreground"
            : "text-muted-foreground"
        }
      >
        •
      </span>
      <span
        className={
          compact ? "min-w-0 flex-1 truncate whitespace-nowrap" : "w-full"
        }
      >
        {getExampleDisplayName(example)}
      </span>
    </Button>
  );
}

function isBuiltInLibraryExample(example: Example): boolean {
  return example.category === BUILTIN_LIBRARY_EXAMPLES_CATEGORY;
}

interface ExampleFolderProps {
  readonly folderKey: string;
  readonly label: string;
  readonly items: readonly Example[];
  readonly expanded: boolean;
  readonly onToggle: () => void;
  readonly onLoadExample: (example: Example) => void;
  readonly canUseServerExamples: boolean;
}

function ExampleFolder({
  folderKey,
  label,
  items,
  expanded,
  onToggle,
  onLoadExample,
  canUseServerExamples,
}: ExampleFolderProps) {
  return (
    <div>
      <Button
        variant="ghost"
        size="sm"
        onClick={onToggle}
        data-role="example-folder"
        data-folder={folderKey}
        tabIndex={0}
        className="w-full px-4 py-1.5 ui-type-section-header text-left flex items-center justify-start gap-1 focus:outline-hidden focus:ring-0 focus-visible:outline-hidden focus-visible:ring-0 [*[data-keyboard-nav='true']_&]:hover:bg-transparent [*[data-keyboard-nav='true']_&]:hover:text-current"
      >
        <ChevronRight
          className={`h-4 w-4 transition-transform ${expanded ? "rotate-90" : ""}`}
        />
        <span className="font-normal w-full">{label}</span>
      </Button>

      {expanded && (
        <div>
          {items.map((example) => (
            <ExampleItem
              key={example.id}
              example={example}
              onLoadExample={onLoadExample}
              canUseServerExamples={canUseServerExamples}
            />
          ))}
        </div>
      )}
    </div>
  );
}

function ExamplesTree({ examples, onLoadExample, canUseServerExamples }: ExamplesTreeProps) {
  const [expandedSource, setExpandedSource] = useState<ExampleSource | null>(
    null,
  );
  const [expandedCategory, setExpandedCategory] = useState<string | null>(null);

  function toggleSource(source: ExampleSource) {
    if (expandedSource === source) {
      setExpandedSource(null);
      setExpandedCategory(null);
    } else {
      setExpandedSource(source);
      setExpandedCategory(null);
    }
  }

  function toggleCategory(source: ExampleSource, category: string) {
    const categoryKey = `${source}:${category}`;
    setExpandedCategory((current) =>
      current === categoryKey ? null : categoryKey,
    );
  }

  // The tour comes first as a flat list; the library examples follow in a folder of their own.
  function renderBuiltInExamples(items: Example[]) {
    const byName = (a: Example, b: Example) =>
      getExampleDisplayName(a).localeCompare(getExampleDisplayName(b));
    const libraryExamples = items.filter(isBuiltInLibraryExample).toSorted(byName);
    return (
      <>
        {items
          .filter((example) => !isBuiltInLibraryExample(example))
          .toSorted(byName)
          .map((example) => (
            <ExampleItem
              key={example.id}
              example={example}
              onLoadExample={onLoadExample}
              canUseServerExamples={canUseServerExamples}
              compact
            />
          ))}
        {libraryExamples.length > 0 && (
          <ExampleFolder
            folderKey={`builtin:${BUILTIN_LIBRARY_EXAMPLES_CATEGORY}`}
            label="Libraries"
            items={libraryExamples}
            expanded={expandedCategory === `builtin:${BUILTIN_LIBRARY_EXAMPLES_CATEGORY}`}
            onToggle={() => toggleCategory("builtin", BUILTIN_LIBRARY_EXAMPLES_CATEGORY)}
            onLoadExample={onLoadExample}
            canUseServerExamples={canUseServerExamples}
          />
        )}
      </>
    );
  }

  const sourceLabels: Record<ExampleSource, string> = {
    builtin: "Built-in",
    external: "External",
  };
  const groupedBySource = groupExamplesBySource(examples);

  return (
    <div className="py-1">
      {(["builtin", "external"] as const)
        .filter((source) => groupedBySource[source].length > 0)
        .map((source) => {
          const isSourceExpanded = expandedSource === source;
          const groupedByCategory = groupExamplesByCategory(
            groupedBySource[source],
          );

          return (
            <div key={source}>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => toggleSource(source)}
                data-role="example-source"
                data-source={source}
                tabIndex={0}
                className="w-full px-2 py-1.5 ui-type-section-header text-left flex items-center justify-start gap-1 focus:outline-hidden focus:ring-0 focus-visible:outline-hidden focus-visible:ring-0 [*[data-keyboard-nav='true']_&]:hover:bg-transparent [*[data-keyboard-nav='true']_&]:hover:text-current"
              >
                <ChevronRight
                  className={`h-4 w-4 transition-transform ${isSourceExpanded ? "rotate-90" : ""}`}
                />
                <span className="font-medium w-full">
                  {sourceLabels[source]}
                </span>
              </Button>

              {isSourceExpanded && (
                <div>
                  {source === "builtin"
                    ? renderBuiltInExamples(groupedBySource.builtin)
                    : Object.entries(groupedByCategory)
                        .toSorted(([a], [b]) => a.localeCompare(b))
                        .map(([category, items]) => (
                          <ExampleFolder
                            key={`${source}:${category}`}
                            folderKey={`${source}:${category}`}
                            label={category.replace(/^\d+-/, "")}
                            items={items.toSorted((a, b) => a.title.localeCompare(b.title))}
                            expanded={expandedCategory === `${source}:${category}`}
                            onToggle={() => toggleCategory(source, category)}
                            onLoadExample={onLoadExample}
                            canUseServerExamples={canUseServerExamples}
                          />
                        ))}
                </div>
              )}
            </div>
          );
        })}
    </div>
  );
}
