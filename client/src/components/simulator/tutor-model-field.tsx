import { useId, useState, type ReactNode } from "react";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import type { TutorModelRecommendation, TutorModelStatus } from "@shared/tutor";
import { TutorModelCheckSection } from "./tutor-model-check";
import { modelEvidence, modelName, pausedSuffix, statusByModel, useCostText, type StatusOf } from "./tutor-model-summary";
import { SETTING_LABEL, SETTING_NOTE } from "./tutor-setting-parts";
import { TutorSettingsError } from "./tutor-settings-error";
import { DisclosureSummary } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";

/** From this many models on, recommendations come first and the list moves behind them; OpenRouter offers several hundred. */
const LONG_LIST = 50;

type SettingsTexts = TutorStrings["settings"];

interface ModelFieldProps {
  readonly tutor: TutorPanelState;
  readonly statusOf: StatusOf;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
}

/** What the learner sees after a model's name: a curated substitute, a check result, a model paused after failures (ADR 0012). */
function modelSuffix(status: TutorModelStatus | undefined, texts: SettingsTexts): string {
  if (!status) return "";
  const substitute = status.role === "fallback" ? texts.substituteSuffix : "";
  return `${substitute}${checkSuffix(status, texts.modelCheck)}${pausedSuffix(status, texts)}`;
}

function checkSuffix({ check }: TutorModelStatus, texts: SettingsTexts["modelCheck"]): string {
  if (!check) return "";
  return check.passed ? texts.passedSuffix : texts.failedSuffix;
}

/** The models by vendor, the part of the ID before the slash; IDs without one stay outside the groups. */
function byVendor(models: readonly string[]): readonly (readonly [string, readonly string[]])[] {
  const groups = new Map<string, string[]>();
  for (const model of models) {
    const vendor = model.includes("/") ? model.slice(0, model.indexOf("/")) : "";
    groups.set(vendor, [...(groups.get(vendor) ?? []), model]);
  }
  return [...groups].sort(([a], [b]) => a.localeCompare(b));
}

const ROLE_ORDER: readonly TutorModelStatus["role"][] = ["approved", "fallback", "checked", "other"];

/** The order in which `Automatic` considers the models; the provider's order within a role. A failed check counts as `other`. */
function byRole(models: readonly string[], statusOf: StatusOf): readonly string[] {
  const roleOf = (model: string) => {
    const status = statusOf.get(model);
    return !status || status.check?.passed === false ? "other" : status.role;
  };
  return ROLE_ORDER.flatMap((role) => models.filter((model) => roleOf(model) === role));
}

const isFree = (status: TutorModelStatus | undefined) => status?.usdPer100Requests === 0;

/** The groups of a long list: first the free models, then the others by vendor. Each model has one place, as a select field needs. */
function listGroups(models: readonly string[], statusOf: StatusOf, freeLabel: string): ReturnType<typeof byVendor> {
  const free = models.filter((model) => isFree(statusOf.get(model)));
  const others = byVendor(models.filter((model) => !free.includes(model)));
  return free.length > 0 ? [[freeLabel, free], ...others] : others;
}

/** The select field with every model; a long list is grouped. */
function ModelSelect({ tutor, disabled, disabledReason, models, statusOf, grouped = false }: ModelFieldProps & {
  readonly models: readonly string[];
  readonly grouped?: boolean;
}) {
  const t = useTutorStrings();
  const costText = useCostText();
  const automatic = tutor.automaticPreview;
  const option = (model: string) => {
    const status = statusOf.get(model);
    const cost = costText(status);
    return <option key={model} value={model}>{model}{modelSuffix(status, t.settings)}{cost ? ` – ${cost}` : ""}</option>;
  };
  return (
    <Select
      id="tutor-model"
      value={tutor.selectedModel}
      onChange={(event) => tutor.setSelectedModel(event.target.value)}
      disabled={disabled}
      title={disabledReason}
      className="mt-1 w-full"
    >
      <option value="auto">{automatic?.model ? t.settings.automaticWith(automatic.model) : t.settings.automatic}</option>
      {grouped
        ? listGroups(models, statusOf, t.settings.freeModels)
          .map(([label, own]) => label ? <optgroup key={label} label={label}>{own.map(option)}</optgroup> : own.map(option))
        : models.map(option)}
    </Select>
  );
}

/** No model of this provider has passed any check yet; learners can only try one themselves. */
const nothingChecked = (tutor: TutorPanelState) => tutor.automaticPreview?.model === null && !tutor.recommendedModels?.length;

/** Every model of a long list with a search, behind a closed disclosure while there is something to recommend. */
function AllModels({ tutor, disabled, disabledReason, statusOf }: ModelFieldProps) {
  const t = useTutorStrings().settings;
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<boolean | null>(null);
  const wanted = search.trim().toLowerCase();
  const matches = tutor.availableModels.filter((model) => model.toLowerCase().includes(wanted));
  // The chosen model stays in the list, else the field would show another one.
  const listed = tutor.availableModels.filter((model) => model === tutor.selectedModel || matches.includes(model));
  const open = opened ?? !tutor.automaticPreview?.model;
  const free = tutor.availableModels.filter((model) => isFree(statusOf.get(model))).length;
  return (
    <details
      open={open}
      onToggle={(event) => { if (event.currentTarget.open !== open) setOpened(event.currentTarget.open); }}
      data-testid="tutor-all-models"
    >
      <DisclosureSummary className="text-ui-sm">{t.otherModel(tutor.availableModels.length, free)}</DisclosureSummary>
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t.modelSearch}
        aria-label={t.modelSearch}
        className="mt-2"
        data-testid="tutor-model-search"
      />
      <label htmlFor="tutor-model" className={`mt-2 block ${SETTING_LABEL}`}>{t.model}</label>
      <ModelSelect tutor={tutor} disabled={disabled} disabledReason={disabledReason} models={listed} statusOf={statusOf} grouped />
      <output className={`mt-1 block ${SETTING_NOTE}`} aria-live="polite" data-testid="tutor-model-matches">
        {t.modelMatches(matches.length, tutor.availableModels.length)}
      </output>
    </details>
  );
}

/** The learner chose a model nobody has checked for the Tutor. */
const isUnchecked = ({ selectedModel }: TutorPanelState, statusOf: StatusOf) =>
  selectedModel !== "auto" && modelEvidence(statusOf.get(selectedModel)) === "unchecked";

function UncheckedWarning() {
  return <p className="text-status-warning" data-testid="tutor-unchecked-warning">{useTutorStrings().settings.notCompared}</p>;
}

/** `Automatic`, the recommended models and a model chosen from the full list, as one group of radio buttons (ADR 0014). */
function RecommendedModels({ tutor, disabled, disabledReason, statusOf, headingId }: ModelFieldProps & { readonly headingId: string }) {
  const t = useTutorStrings().settings;
  const costText = useCostText();
  const group = useId();
  const recommended = tutor.recommendedModels ?? [];
  const automatic = tutor.automaticPreview;
  const chosenElsewhere = tutor.selectedModel !== "auto" && !recommended.some(({ model }) => model === tutor.selectedModel);

  const row = (value: string, name: string, details: readonly (string | undefined)[], extra?: ReactNode) => (
    <div key={value} className="flex items-start gap-2">
      <Radio
        id={`${group}-${value}`}
        name={group}
        value={value}
        checked={tutor.selectedModel === value}
        onChange={() => tutor.setSelectedModel(value)}
        disabled={disabled}
        title={disabledReason}
        aria-describedby={`${group}-${value}-details`}
        className="mt-0.5"
      />
      <div className="min-w-0">
        <label htmlFor={`${group}-${value}`} className="block break-words text-ui-sm text-foreground">{name}</label>
        <div id={`${group}-${value}-details`} className={`break-words ${SETTING_NOTE}`}>
          {details.filter(Boolean).join(" · ")}
          {extra}
        </div>
      </div>
    </div>
  );
  const recommendation = ({ model, evidence, name, hint }: TutorModelRecommendation) => {
    const status = statusOf.get(model);
    return row(model, name ?? model, [
      `${t.evidence[evidence]}${pausedSuffix(status, t)}`,
      hint && t.modelHints[hint],
      costText(status),
    ]);
  };
  const chosenStatus = statusOf.get(tutor.selectedModel);
  return (
    <fieldset aria-labelledby={headingId} data-testid="tutor-model-recommendations">
      <div className="flex flex-col gap-2">
        {row("auto", t.automaticRecommended, automatic?.model
          ? [t.automaticUses(modelName(tutor, automatic.model)), costText(statusOf.get(automatic.model))]
          : [automatic ? t.automaticNone : undefined])}
        {recommended.map(recommendation)}
        {chosenElsewhere && row(
          tutor.selectedModel,
          `${tutor.selectedModel}${modelSuffix(chosenStatus, t)}`,
          [t.chosenFromList, costText(chosenStatus)],
          isUnchecked(tutor, statusOf) && <UncheckedWarning />,
        )}
      </div>
      {nothingChecked(tutor) && (
        <p className="mt-2 text-ui-sm text-status-warning" role="note" data-testid="tutor-no-recommendation">{t.noRecommendation}</p>
      )}
    </fieldset>
  );
}

/** The check helps with a model that no person has approved; a run stays visible where it was started. */
function offersCheck({ selectedModel, modelCheck }: TutorPanelState, statusOf: StatusOf): boolean {
  if (selectedModel === "auto") return false;
  const run = modelCheck?.run;
  return modelEvidence(statusOf.get(selectedModel)) !== "approved" || run?.status === "running" || run?.model === selectedModel;
}

/** The model choice with the check of a chosen model; opened from the overview (LearningQuestions 10.8, ADR 0014). */
export function TutorModelView({ tutor, headingId }: { readonly tutor: TutorPanelState; readonly headingId: string }) {
  const t = useTutorStrings();
  const serverMissing = !tutor.capabilities.canUseTutor;
  const statusOf = statusByModel(tutor);
  const field = {
    tutor,
    statusOf,
    disabled: tutor.modelsLoading || serverMissing,
    disabledReason: serverMissing ? t.panel.serverRequired : undefined,
  };
  const isLong = tutor.availableModels.length >= LONG_LIST;
  return (
    <>
      <TutorSettingsError tutor={tutor} at="model" wayOut={false} />
      {isLong ? <RecommendedModels {...field} headingId={headingId} /> : (
        <div>
          <label htmlFor="tutor-model" className={SETTING_LABEL}>{t.settings.model}</label>
          <ModelSelect {...field} models={byRole(tutor.availableModels, statusOf)} />
          {isUnchecked(tutor, statusOf) && <div className="mt-1 text-ui-xs"><UncheckedWarning /></div>}
        </div>
      )}
      {tutor.modelCheck && offersCheck(tutor, statusOf) && (
        <TutorModelCheckSection
          model={tutor.selectedModel}
          result={statusOf.get(tutor.selectedModel)?.check}
          check={tutor.modelCheck}
          disabled={field.disabled}
        />
      )}
      {isLong && <AllModels {...field} />}
    </>
  );
}
