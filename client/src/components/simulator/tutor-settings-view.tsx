import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { getStatusTextClass } from "@/lib/status-semantics";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import { TutorAccessView } from "./tutor-access-view";
import { TutorModelView } from "./tutor-model-field";
import { TutorSettingsOverview } from "./tutor-settings-overview";

/** `setup` asks for the access only; `overview` shows what applies; the other two are opened from it (LearningQuestions 10.8). */
type SettingsView = "setup" | "overview" | "access" | "model";

function headingOf(view: SettingsView, t: TutorStrings): string {
  switch (view) {
    case "setup": return t.start.setUp;
    case "access": return t.settings.access;
    case "model": return t.settings.modelChoice;
    default: return t.settings.title;
  }
}

/**
 * Which part of the settings is open. Without a key it is the setup. A key whose model list arrives has worked:
 * the setup and the access then give way to the overview, or to the model choice if `Automatic` has no model.
 */
function useSettingsView(tutor: TutorPanelState) {
  const hasKey = tutor.credential.trim().length > 0;
  const hasModels = tutor.availableModels.length > 0;
  const [view, setView] = useState<SettingsView>(hasKey ? "overview" : "setup");
  const [hadModels, setHadModels] = useState(hasModels);
  if (!hasKey && view !== "setup") setView("setup");
  if (hadModels !== hasModels) {
    setHadModels(hasModels);
    if (hasModels && (view === "setup" || view === "access")) {
      setView(tutor.automaticPreview?.model === null ? "model" : "overview");
    }
  }
  return [view, setView] as const;
}

/**
 * The Tutor settings (LearningQuestions 10.8, 10.9); loaded when the learner opens them, the page's start does not
 * need them. Every change applies at once; opening and leaving them keep the question, the draft and the history.
 */
export function TutorSettingsView({ tutor, onApply, hasQuestion = false }: {
  readonly tutor: TutorPanelState;
  readonly onApply: () => void;
  /** Whether leaving returns to an open question; the back action then says so. */
  readonly hasQuestion?: boolean;
}) {
  const t = useTutorStrings();
  const [view, setView] = useSettingsView(tutor);
  const heading = useRef<HTMLHeadingElement>(null);
  const shownView = useRef(view);
  const serverMissing = !tutor.capabilities.canUseTutor;
  const isSubview = view === "access" || view === "model";

  // The control that opened the next view is gone; focus continues at the new heading instead of the page's start.
  useEffect(() => {
    if (shownView.current === view) return;
    shownView.current = view;
    heading.current?.focus();
  }, [view]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-4 text-left pr-[calc(1rem+var(--ui-floating-nav-inset))]" data-testid="tutor-api-key-view">
      <div>
        {isSubview ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setView("overview")} data-testid="tutor-settings-overview-back">
            <ArrowLeft aria-hidden="true" />
            {t.settings.title}
          </Button>
        ) : (
          <Button type="button" variant="outline" size="sm" onClick={onApply} data-testid="tutor-settings-back">
            <ArrowLeft aria-hidden="true" />
            {hasQuestion ? t.settings.backToQuestion : t.settings.back}
          </Button>
        )}
      </div>
      <h2 ref={heading} id="tutor-settings-heading" tabIndex={-1} className="mt-4 font-semibold text-foreground outline-hidden">
        {headingOf(view, t)}
      </h2>
      {serverMissing && (
        <output className="mt-2 text-ui-sm text-muted-foreground" aria-live="polite">{t.panel.serverRequired}</output>
      )}
      <div className="mt-4 flex w-full max-w-xl flex-col gap-4">
        {(view === "setup" || view === "access") && <TutorAccessView tutor={tutor} firstSetup={view === "setup"} />}
        {view === "overview" && (
          <TutorSettingsOverview tutor={tutor} onChangeAccess={() => setView("access")} onChangeModel={() => setView("model")} />
        )}
        {view === "model" && <TutorModelView tutor={tutor} headingId="tutor-settings-heading" />}
        {tutor.error && <p className={`text-ui-sm ${getStatusTextClass("error")}`} role="alert">{tutor.error}</p>}
      </div>
    </div>
  );
}
