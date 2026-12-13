import { lazy, Suspense, useEffect, useState } from "react";
import { BookOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getServerCapabilities } from "@/lib/server-capabilities";
import type { ExamplesMenuProps } from "@/components/features/examples-menu-panel";

/**
 * The Examples button of the header. The menu itself (catalogs, loading of an example, board question) is a
 * chunk of its own that loads on the first click or on Cmd/Ctrl+E, so the page shows up without it. The button
 * keeps its place and size while the chunk loads.
 */
const ExamplesMenuPanel = lazy(() =>
  import("@/components/features/examples-menu-panel").then((module) => ({ default: module.ExamplesMenuPanel })),
);

function ExamplesButton({ capabilities, onClick }: { readonly capabilities: ExamplesMenuProps["capabilities"] & object; readonly onClick?: () => void }) {
  return (
    <Button
      variant="outline"
      size="icon"
      aria-label="Examples"
      title={capabilities.canUseServerExamples ? "Examples (Cmd/Ctrl+E)" : "Server connection required"}
      disabled={!capabilities.canUseServerExamples}
      onClick={onClick}
      data-testid="examples-menu-trigger"
    >
      <BookOpen className="h-4 w-4" />
    </Button>
  );
}

export function ExamplesMenu(props: ExamplesMenuProps) {
  const capabilities = props.capabilities ?? getServerCapabilities(true);
  const [requested, setRequested] = useState(false);
  const canUseServerExamples = capabilities.canUseServerExamples;

  // Cmd/Ctrl+E before the chunk is there loads it and opens the menu; the loaded menu takes over the shortcut.
  useEffect(() => {
    if (requested) return;
    const isMac = /Mac|Macintosh/.test(navigator.userAgent);
    const onKey = (event: KeyboardEvent) => {
      if (!((isMac ? event.metaKey : event.ctrlKey) && !event.shiftKey && event.code === "KeyE")) return;
      event.preventDefault();
      event.stopPropagation();
      try {
        event.stopImmediatePropagation();
      } catch {}
      if (canUseServerExamples) setRequested(true);
    };
    document.addEventListener("keydown", onKey, { capture: true });
    return () => document.removeEventListener("keydown", onKey, { capture: true });
  }, [requested, canUseServerExamples]);

  if (!requested) return <ExamplesButton capabilities={capabilities} onClick={() => setRequested(true)} />;
  return (
    <Suspense fallback={<ExamplesButton capabilities={capabilities} />}>
      <ExamplesMenuPanel {...props} capabilities={capabilities} initiallyOpen />
    </Suspense>
  );
}
