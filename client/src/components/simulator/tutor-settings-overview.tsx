import { useState } from "react";
import { Checkbox } from "@/components/ui/checkbox";
import { DisclosureSummary } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { readTutorAspectPlanning, writeTutorAspectPlanning } from "@/lib/tutor-aspect-preference";
import { useTutorStrings } from "@/lib/tutor-strings";
import { TutorLanguageField } from "./tutor-language-field";
import { useTutorModelSummary } from "./tutor-model-summary";
import { TutorProviderTerms } from "./tutor-provider-field";
import { ExplainedSetting, SETTING_LABEL, SETTING_NOTE, SettingRow } from "./tutor-setting-parts";
import { TutorSettingsError } from "./tutor-settings-error";
import { providerName, TutorTransparencyNote } from "./tutor-text";

/** The model that applies, how well it is known and what it costs, and which model gave the last answer. */
function ModelRow({ tutor, onChange }: { readonly tutor: TutorPanelState; readonly onChange: () => void }) {
  const t = useTutorStrings().settings;
  const summary = useTutorModelSummary(tutor);
  return (
    <SettingRow label={t.model} value={summary.name} changeLabel={t.changeModel} onChange={onChange} testId="tutor-model-row">
      {tutor.modelsLoading
        ? <output className={`block ${SETTING_NOTE}`} aria-live="polite">{t.loadingModels}</output>
        : summary.details && <p className={SETTING_NOTE} data-testid="tutor-model-details">{summary.details}</p>}
      {summary.substitute && <p className={SETTING_NOTE} data-testid="tutor-automatic-substitute">{t.automaticSubstituteNote}</p>}
      {tutor.lastUsedModel && (
        <p className={SETTING_NOTE} data-testid="tutor-model-in-use">
          {t.lastAnswerFrom(tutor.lastUsedModel)}
          {tutor.lastAnswerSubstitute ? t.substituteAnswer : ""}
          {tutor.selectedModel === "auto" ? t.chosenByAutomatic : ""}
        </p>
      )}
      <TutorSettingsError tutor={tutor} at="model" />
    </SettingRow>
  );
}

/** What learners must be able to look up at any time (LearningQuestions 10.9), in one place. */
function SettingsNotes({ tutor }: { readonly tutor: TutorPanelState }) {
  const t = useTutorStrings().settings;
  const hasCosts = (tutor.modelStatus ?? []).some(({ usdPer100Requests }) => usdPer100Requests !== undefined);
  return (
    <details data-testid="tutor-settings-notes">
      <DisclosureSummary className="text-ui-sm">{t.notes}</DisclosureSummary>
      <div className="mt-2 flex flex-col gap-2">
        <TutorTransparencyNote config={tutor.config} />
        <p className={SETTING_NOTE}>{t.keyNote}</p>
        <TutorProviderTerms config={tutor.config} />
        {hasCosts && <p className={SETTING_NOTE} data-testid="tutor-model-cost-note">{t.modelCost.note}</p>}
      </div>
    </details>
  );
}

/** Everything that applies at the moment; choices and explanations open on demand (LearningQuestions 10.8). */
export function TutorSettingsOverview({ tutor, onChangeAccess, onChangeModel }: {
  readonly tutor: TutorPanelState;
  readonly onChangeAccess: () => void;
  readonly onChangeModel: () => void;
}) {
  const t = useTutorStrings().settings;
  const [aspectPlanning, setAspectPlanning] = useState(readTutorAspectPlanning);
  return (
    <>
      <SettingRow
        label={t.access}
        value={`${providerName(tutor.config)} · ${t.keyEntered}`}
        changeLabel={t.changeAccess}
        onChange={onChangeAccess}
        testId="tutor-access-row"
      >
        <TutorSettingsError tutor={tutor} at="access" />
      </SettingRow>
      <ModelRow tutor={tutor} onChange={onChangeModel} />

      <ExplainedSetting label={t.difficulty} help={t.difficultyHelp} helpId="tutor-difficulty-help">
        <label htmlFor="tutor-difficulty" className={SETTING_LABEL}>{t.difficulty}</label>
        <Input
          id="tutor-difficulty"
          type="number"
          min={1}
          max={100}
          step={1}
          value={tutor.configuredDifficulty ?? 30}
          onChange={(event) => tutor.setConfiguredDifficulty(Number(event.target.value))}
          className="w-20"
          aria-describedby="tutor-effective-difficulty tutor-difficulty-help"
        />
        <span id="tutor-effective-difficulty" className={SETTING_NOTE} data-testid="tutor-effective-difficulty">
          {t.effectiveDifficulty(tutor.effectiveDifficulty)}
        </span>
      </ExplainedSetting>

      <ExplainedSetting label={t.aspectPlanning} help={t.aspectPlanningHelp} helpId="tutor-aspect-planning-help">
        <Checkbox
          id="tutor-aspect-planning"
          checked={aspectPlanning}
          onCheckedChange={(value) => {
            writeTutorAspectPlanning(value === true);
            setAspectPlanning(value === true);
          }}
          aria-describedby="tutor-aspect-planning-help"
          data-testid="tutor-aspect-planning"
        />
        <label htmlFor="tutor-aspect-planning" className={SETTING_LABEL}>{t.aspectPlanning}</label>
      </ExplainedSetting>

      <TutorLanguageField />
      <SettingsNotes tutor={tutor} />
    </>
  );
}
