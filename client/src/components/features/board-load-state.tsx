import { Button } from "@/components/ui/button";

/** Shown in place of the board until its images are loaded, or when they cannot be. */
export function BoardLoadState({ failed, onRetry }: { readonly failed: boolean; readonly onRetry: () => void }) {
  if (!failed) return <div className="text-loading-text">Loading Arduino Board...</div>;
  return (
    <div className="flex flex-col items-center gap-2 text-loading-text" role="alert">
      <span>Board image could not be loaded</span>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>Retry</Button>
    </div>
  );
}
