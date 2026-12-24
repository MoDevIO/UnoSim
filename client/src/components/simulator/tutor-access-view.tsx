import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { useTutorStrings } from "@/lib/tutor-strings";
import { TutorLanguageField } from "./tutor-language-field";
import { TutorProviderField } from "./tutor-provider-field";
import { SETTING_LABEL, SETTING_NOTE } from "./tutor-setting-parts";
import { TutorSettingsError } from "./tutor-settings-error";
import { TutorTransparencyNote } from "./tutor-text";

/**
 * Provider and key, with what the learner has to know before the first request (LearningQuestions 10.9).
 * The first setup adds the language, so that nobody has to finish it in one they do not read.
 */
export function TutorAccessView({ tutor, firstSetup }: { readonly tutor: TutorPanelState; readonly firstSetup: boolean }) {
  const t = useTutorStrings();
  return (
    <>
      <TutorTransparencyNote config={tutor.config} />
      <TutorProviderField tutor={tutor} labelClass={SETTING_LABEL} />
      <div>
        <label htmlFor="tutor-api-key" className={SETTING_LABEL}>{t.settings.apiKey}</label>
        <div className="mt-1 flex flex-wrap gap-2">
          <Input
            id="tutor-api-key"
            type="password"
            value={tutor.credential}
            onChange={(event) => tutor.setCredential(event.target.value)}
            disabled={!tutor.capabilities.canConfigureTutor}
            title={tutor.capabilities.canConfigureTutor ? undefined : t.panel.serverRequired}
            autoComplete="off"
            spellCheck={false}
            className="min-w-0 flex-1 basis-48"
          />
          {tutor.credential.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={tutor.clearCredential} data-testid="tutor-clear-key">
              {t.settings.clearKey}
            </Button>
          )}
        </div>
        <p className={`mt-1 ${SETTING_NOTE}`}>{t.settings.keyNote}</p>
        <output className={`mt-1 block ${SETTING_NOTE}`} aria-live="polite" data-testid="tutor-key-checking">
          {tutor.modelsLoading ? t.settings.checkingKey : ""}
        </output>
        <TutorSettingsError tutor={tutor} at="access" />
      </div>
      {firstSetup && <TutorLanguageField />}
    </>
  );
}
