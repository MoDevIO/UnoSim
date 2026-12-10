import { useEffect } from "react";
import { ToastAction } from "@/components/ui/toast";
import { useToast } from "@/hooks/use-toast";

/**
 * A deployment replaces the lazy chunks; a tab that stays open then fails to load the next one and
 * Vite raises `vite:preloadError`. The page is not reloaded by itself, because that would discard the
 * learner's code: a notice asks them to download their files first.
 */
export function usePreloadErrorNotice(): void {
  const { toast } = useToast();
  useEffect(() => {
    const onPreloadError = (event: Event) => {
      event.preventDefault();
      toast({
        title: "A new version of UnoSim is available",
        description: "Download your files, then reload the page.",
        action: <ToastAction altText="Reload the page" onClick={() => globalThis.location.reload()}>Reload</ToastAction>,
      });
    };
    globalThis.addEventListener("vite:preloadError", onPreloadError);
    return () => globalThis.removeEventListener("vite:preloadError", onPreloadError);
  }, [toast]);
}
