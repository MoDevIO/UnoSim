import { lazy, Suspense, useCallback, useMemo, type ComponentProps } from "react";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";
import { useToast } from "@/hooks/use-toast";
import type { CodeActivityDiagramDialog } from "@/components/features/code-activity-diagram-dialog";

type DialogProps = ComponentProps<typeof CodeActivityDiagramDialog>;
const loadDialog = () => import("@/components/features/code-activity-diagram-dialog").then((module) => ({ default: module.CodeActivityDiagramDialog }));

/**
 * The activity diagram dialog, loaded when it is first opened (it is not part of the initial load path). When
 * the chunk cannot be loaded, the dialog closes with a message, and the next opening loads it again.
 */
export function LazyCodeActivityDialog({ load = loadDialog, ...props }: DialogProps & { readonly load?: typeof loadDialog }) {
  const { toast } = useToast();
  // A failed import stays failed in a lazy component; every opening of the dialog makes a new one.
  const Dialog = useMemo(() => lazy(load), [load]);
  const { onOpenChange } = props;
  const failed = useCallback(() => {
    onOpenChange(false);
    toast({ title: "The activity diagram could not be loaded. Try again.", variant: "destructive" });
  }, [onOpenChange, toast]);
  return (
    <PanelErrorBoundary name="Activity diagram dialog" fallback={null} onError={failed}>
      <Suspense fallback={null}>
        <Dialog {...props} />
      </Suspense>
    </PanelErrorBoundary>
  );
}
