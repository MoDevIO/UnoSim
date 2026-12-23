import { ArrowLeft } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { getStatusTextClass } from "@/lib/status-semantics";
import { readTutorAspectPlanning, writeTutorAspectPlanning } from "@/lib/tutor-aspect-preference";
import { useTutorLanguage, writeTutorLanguage } from "@/lib/tutor-language";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import { isTutorLanguage, TUTOR_LANGUAGES, type TutorLanguage } from "@shared/tutor-language";
import type { TutorModelStatus } from "@shared/tutor";
import { TutorModelCheckSection } from "./tutor-model-check";
import { TutorProviderField } from "./tutor-provider-field";
import { TutorTransparencyNote } from "./tutor-text";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";

const FIELD_LABEL = "text-ui-xs font-medium text-foreground";

/** Each language in its own words, so that a learner who does not read the current one still finds theirs. */
const LANGUAGE_NAMES: Readonly<Record<TutorLanguage, string>> = { de: "Deutsch", en: "English" };

/** What the learner sees after a model's name: a curated substitute, a check result, a model paused after failures (ADR 0012). */
function modelSuffix(status: TutorModelStatus | undefined, texts: TutorStrings["settings"]): string {
  if (!status) return "";
  const substitute = status.role === "fallback" ? texts.substituteSuffix : "";
  const paused = status.health === "cooling-down" ? texts.pausedSuffix : "";
  return `${substitute}${checkSuffix(status, texts.modelCheck)}${paused}`;
}

function checkSuffix({ check }: TutorModelStatus, texts: TutorStrings["settings"]["modelCheck"]): string {
  if (!check) return "";
  return check.passed ? texts.passedSuffix : texts.failedSuffix;
}

/** From this many models on, a search field shortens the list; OpenRouter offers several hundred. */
const SEARCHABLE_MODELS = 50;

/** The model choice with what `Automatic` would ask, the check of a chosen model and the model of the last answer. */
function ModelField({ tutor, serverMissing }: { readonly tutor: TutorPanelState; readonly serverMissing: boolean }) {
  const t = useTutorStrings();
  const automatic = tutor.automaticPreview;
  const [search, setSearch] = useState("");
  const searchable = tutor.availableModels.length >= SEARCHABLE_MODELS;
  const wanted = searchable ? search.trim().toLowerCase() : "";
  const matches = tutor.availableModels.filter((model) => model.toLowerCase().includes(wanted));
  // The chosen model stays in the list, else the field would show another one.
  const listed = tutor.availableModels.filter((model) => model === tutor.selectedModel || matches.includes(model));
  const statusOf = new Map((tutor.modelStatus ?? []).map((status) => [status.model, status] as const));
  return (
    <div>
      <label htmlFor="tutor-model" className={FIELD_LABEL}>{t.settings.model}</label>
      {searchable && (
        <Input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder={t.settings.modelSearch}
          aria-label={t.settings.modelSearch}
          className="mt-1"
          data-testid="tutor-model-search"
        />
      )}
      <Select
        id="tutor-model"
        value={tutor.selectedModel}
        onChange={(event) => tutor.setSelectedModel(event.target.value)}
        disabled={tutor.modelsLoading || serverMissing}
        title={serverMissing ? t.panel.serverRequired : undefined}
        className="mt-1 w-full"
      >
        <option value="auto">{automatic?.model ? t.settings.automaticWith(automatic.model) : t.settings.automatic}</option>
        {listed.map((model) => <option key={model} value={model}>{model}{modelSuffix(statusOf.get(model), t.settings)}</option>)}
      </Select>
      {searchable && (
        <output className="mt-1 block text-ui-xs text-muted-foreground" aria-live="polite" data-testid="tutor-model-matches">
          {t.settings.modelMatches(matches.length, tutor.availableModels.length)}
        </output>
      )}
      {tutor.selectedModel === "auto" && automatic?.model && automatic.substitute && (
        <p className="mt-1 text-ui-xs text-muted-foreground" data-testid="tutor-automatic-substitute">{t.settings.automaticSubstituteNote}</p>
      )}
      {tutor.modelCheck && tutor.selectedModel !== "auto" && (
        <TutorModelCheckSection
          model={tutor.selectedModel}
          result={statusOf.get(tutor.selectedModel)?.check}
          check={tutor.modelCheck}
          disabled={tutor.modelsLoading || serverMissing}
        />
      )}
      {tutor.lastUsedModel && (
        <p className="mt-1 text-ui-xs text-muted-foreground" data-testid="tutor-model-in-use">
          {t.settings.lastAnswerFrom(tutor.lastUsedModel)}
          {tutor.lastAnswerSubstitute ? t.settings.substituteAnswer : ""}
          {tutor.selectedModel === "auto" ? t.settings.chosenByAutomatic : ""}
        </p>
      )}
    </div>
  );
}

/**
 * Language, provider, access, model, difficulty (LearningQuestions 10.8, 10.9) and planning by aspects; loaded when the learner opens it,
 * the page's start does not need it. Opening and leaving it keep the question, the draft and the history.
 */
export function TutorSettingsView({ tutor, onApply, hasQuestion = false }: {
  readonly tutor: TutorPanelState;
  readonly onApply: () => void;
  /** Whether leaving returns to an open question; the back action then says so. */
  readonly hasQuestion?: boolean;
}) {
  const t = useTutorStrings();
  const language = useTutorLanguage();
  const serverMissing = !tutor.capabilities.canUseTutor;
  const [aspectPlanning, setAspectPlanning] = useState(readTutorAspectPlanning);
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-auto px-4 py-4 text-left pr-[calc(1rem+var(--ui-floating-nav-inset))]" data-testid="tutor-api-key-view">
      <div>
        <Button type="button" variant="outline" size="sm" onClick={onApply} data-testid="tutor-settings-back">
          <ArrowLeft aria-hidden="true" />
          {hasQuestion ? t.settings.backToQuestion : t.settings.back}
        </Button>
      </div>
      <h2 className="mt-4 font-semibold text-foreground">{t.settings.title}</h2>
      {serverMissing && (
        <output className="mt-2 text-ui-sm text-muted-foreground" aria-live="polite">{t.panel.serverRequired}</output>
      )}
      <TutorTransparencyNote config={tutor.config} className="mt-2" />

      <div className="mt-4 flex w-full max-w-xl flex-col gap-4">
        <div>
          <label htmlFor="tutor-language" className={FIELD_LABEL}>{t.settings.language}</label>
          <Select
            id="tutor-language"
            value={language}
            onChange={(event) => { if (isTutorLanguage(event.target.value)) writeTutorLanguage(event.target.value); }}
            className="mt-1 w-full"
            data-testid="tutor-language"
          >
            {TUTOR_LANGUAGES.map((option) => <option key={option} value={option} lang={option}>{LANGUAGE_NAMES[option]}</option>)}
          </Select>
        </div>

        <TutorProviderField tutor={tutor} labelClass={FIELD_LABEL} />

        <div>
          <label htmlFor="tutor-api-key" className={FIELD_LABEL}>{t.settings.apiKey}</label>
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
          <p className="mt-1 text-ui-xs text-muted-foreground">{t.settings.keyNote}</p>
        </div>

        <ModelField tutor={tutor} serverMissing={serverMissing} />

        <div>
          <label htmlFor="tutor-difficulty" className={FIELD_LABEL}>{t.settings.difficulty}</label>
          <Input
            id="tutor-difficulty"
            type="number"
            min={1}
            max={100}
            step={1}
            value={tutor.configuredDifficulty ?? 30}
            onChange={(event) => tutor.setConfiguredDifficulty(Number(event.target.value))}
            className="mt-1"
            title={t.settings.difficultyTitle}
          />
          <p className="mt-1 text-ui-xs text-muted-foreground" data-testid="tutor-effective-difficulty">
            {t.settings.effectiveDifficulty(tutor.effectiveDifficulty)}
          </p>
        </div>

        <div>
          <div className="flex items-center gap-2">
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
            <label htmlFor="tutor-aspect-planning" className={FIELD_LABEL}>{t.settings.aspectPlanning}</label>
          </div>
          <p id="tutor-aspect-planning-help" className="mt-1 text-ui-xs text-muted-foreground">
            {t.settings.aspectPlanningHelp}
          </p>
        </div>

        {tutor.error && <p className={`text-ui-sm ${getStatusTextClass("error")}`} role="alert">{tutor.error}</p>}

        <Button type="button" className="w-full sm:w-auto sm:self-start" onClick={onApply} data-testid="tutor-apply-key">
          {t.settings.apply}
        </Button>
      </div>
    </div>
  );
}
