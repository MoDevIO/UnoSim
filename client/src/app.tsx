import { Switch, Route } from "wouter";
import { queryClient } from "./lib/query-client";
import { QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { ErrorBoundary } from "@/components/ui/error-boundary";
import { PanelErrorBoundary } from "@/components/ui/panel-error-boundary";
import { usePreloadErrorNotice } from "@/hooks/use-preload-error-notice";
import ArduinoSimulator from "@/pages/arduino-simulator";
import NotFound from "@/pages/not-found";
import React from "react";
import { isMac } from "@/lib/platform";

// Settings is opened on demand and has no realtime simulation state.
const SettingsDialog = React.lazy(() => import("@/components/features/settings-dialog"));

function Router() {
  return (
    <Switch>
      <Route path="/" component={ArduinoSimulator} />
      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const openSettings = React.useCallback(() => setSettingsOpen(true), []);
  usePreloadErrorNotice();
  const disableToasts =
    import.meta.env.VITE_DISABLE_TOASTS === "true" ||
    (typeof globalThis !== "undefined" &&
      globalThis.__DISABLE_TOASTS === true);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Open Settings dialog with Meta/Ctrl + , (comma)
      const isSettings = (isMac ? e.metaKey : e.ctrlKey) && e.code === "Comma";
      if (isSettings) {
        e.preventDefault();
        e.stopPropagation();
        openSettings();
      }
    };

    // Also listen to a custom event so other parts of the app can request opening settings
    const onOpenSettings = () => openSettings();

    document.addEventListener("keydown", onKey, { capture: true });
    globalThis.addEventListener("open-settings", onOpenSettings as EventListener);
    return () => {
      document.removeEventListener("keydown", onKey, { capture: true });
      globalThis.removeEventListener(
        "open-settings",
        onOpenSettings as EventListener,
      );
    };
  }, [openSettings]);

  return (
    <ErrorBoundary>
      <QueryClientProvider client={queryClient}>
        <TooltipProvider>
          {!disableToasts && <Toaster />}
          <PanelErrorBoundary name="Settings dialog" fallback={null}>
            <React.Suspense fallback={null}>
              <SettingsDialog open={settingsOpen} onOpenChange={setSettingsOpen} />
            </React.Suspense>
          </PanelErrorBoundary>
          <Router />
        </TooltipProvider>
      </QueryClientProvider>
    </ErrorBoundary>
  );
}

export default App;
