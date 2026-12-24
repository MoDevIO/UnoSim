import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { getStatusTextClass } from "@/lib/status-semantics";
import { isTutorAccessCode, tutorErrorPlace } from "@/lib/tutor-error-place";
import { useTutorStrings } from "@/lib/tutor-strings";

/**
 * The failure at the setting that causes it (LearningQuestions 10.8), with a way out where one fits: loading the
 * models again, or `Automatic` instead of a model that fails. Neither repeats the learner's request.
 */
export function TutorSettingsError({ tutor, at, wayOut = true }: {
  readonly tutor: TutorPanelState;
  readonly at: ReturnType<typeof tutorErrorPlace>;
  /** Off where the choice that helps is already in view. */
  readonly wayOut?: boolean;
}) {
  const t = useTutorStrings();
  if (!tutor.error || tutorErrorPlace(tutor.errorCode, tutor.failedRequest) !== at) return null;

  const automatic = tutor.automaticPreview?.model;
  let action: ReactNode = null;
  if (at === "access" && !isTutorAccessCode(tutor.errorCode)) {
    action = (
      <Button type="button" variant="outline" size="sm" onClick={() => void tutor.loadModels()} data-testid="tutor-settings-reload">
        {t.wayOut.retry}
      </Button>
    );
  } else if (at === "model" && tutor.selectedModel !== "auto" && automatic && automatic !== tutor.selectedModel) {
    action = (
      <Button type="button" variant="outline" size="sm" onClick={() => tutor.setSelectedModel("auto")} data-testid="tutor-settings-use-automatic">
        {t.settings.useAutomatic}
      </Button>
    );
  }
  return (
    <div className="mt-1 flex flex-col items-start gap-2" data-testid={`tutor-settings-error-${at}`}>
      <p className={`text-ui-sm ${getStatusTextClass("error")}`} role="alert">{tutor.error}</p>
      {wayOut && action}
    </div>
  );
}
