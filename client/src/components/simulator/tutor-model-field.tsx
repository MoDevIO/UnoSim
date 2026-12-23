import { useId, useState, type ReactNode } from "react";
import type { TutorPanelState } from "@/hooks/use-tutor";
import { useTutorLanguage } from "@/lib/tutor-language";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import type { TutorLanguage } from "@shared/tutor-language";
import type { TutorModelRecommendation, TutorModelStatus } from "@shared/tutor";
import { TutorModelCheckSection } from "./tutor-model-check";
import { DisclosureSummary } from "@/components/ui/disclosure";
import { Input } from "@/components/ui/input";
import { Radio } from "@/components/ui/radio";
import { Select } from "@/components/ui/select";

/** From this many models on, recommendations come first and the list moves behind them; OpenRouter offers several hundred. */
const LONG_LIST = 50;
const NOTE = "text-ui-xs text-muted-foreground";
const NUMBER_LOCALES: Readonly<Record<TutorLanguage, string>> = { de: "de-DE", en: "en-US" };

type SettingsTexts = TutorStrings["settings"];
type StatusOf = ReadonlyMap<string, TutorModelStatus>;

interface ModelFieldProps {
  readonly tutor: TutorPanelState;
  readonly labelClass: string;
  readonly disabled: boolean;
  readonly disabledReason: string | undefined;
}

/** The estimated cost of 100 Tutor requests in words; undefined when the provider names no price. */
function useCostText(): (status: TutorModelStatus | undefined) => string | undefined {
  const texts = useTutorStrings().settings.modelCost;
  const format = new Intl.NumberFormat(NUMBER_LOCALES[useTutorLanguage()], { style: "currency", currency: "USD" });
  return (status) => {
    const usd = status?.usdPer100Requests;
    if (usd === undefined) return undefined;
    if (usd === 0) return texts.free;
    return usd < 0.01 ? texts.below(format.format(0.01)) : texts.about(format.format(usd));
  };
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

function pausedSuffix(status: TutorModelStatus | undefined, texts: SettingsTexts): string {
  return status?.health === "cooling-down" ? texts.pausedSuffix : "";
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

/** The groups of a long list: first the free models, then the others by vendor. Each model has one place, as a select field needs. */
function listGroups(models: readonly string[], statusOf: StatusOf, freeLabel: string): ReturnType<typeof byVendor> {
  const isFree = (model: string) => statusOf.get(model)?.usdPer100Requests === 0;
  const free = models.filter(isFree);
  const others = byVendor(models.filter((model) => !isFree(model)));
  return free.length > 0 ? [[freeLabel, free], ...others] : others;
}

/** The select field with every model; a long list is grouped. */
function ModelSelect({ tutor, disabled, disabledReason, models, statusOf, grouped = false }: Omit<ModelFieldProps, "labelClass"> & {
  readonly models: readonly string[];
  readonly statusOf: StatusOf;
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
function AllModels({ tutor, labelClass, disabled, disabledReason, statusOf }: ModelFieldProps & { readonly statusOf: StatusOf }) {
  const t = useTutorStrings().settings;
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<boolean | null>(null);
  const wanted = search.trim().toLowerCase();
  const matches = tutor.availableModels.filter((model) => model.toLowerCase().includes(wanted));
  // The chosen model stays in the list, else the field would show another one.
  const listed = tutor.availableModels.filter((model) => model === tutor.selectedModel || matches.includes(model));
  const open = opened ?? !tutor.automaticPreview?.model;
  return (
    <details
      className="mt-2"
      open={open}
      onToggle={(event) => { if (event.currentTarget.open !== open) setOpened(event.currentTarget.open); }}
      data-testid="tutor-all-models"
    >
      <DisclosureSummary className="text-ui-xs">
        {t.allModels(tutor.availableModels.length)}{nothingChecked(tutor) ? "" : t.forExperienced}
      </DisclosureSummary>
      {!nothingChecked(tutor) && <p className={`mt-1 ${NOTE}`}>{t.allModelsNote}</p>}
      <Input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t.modelSearch}
        aria-label={t.modelSearch}
        className="mt-1"
        data-testid="tutor-model-search"
      />
      <label htmlFor="tutor-model" className={`mt-2 block ${labelClass}`}>{t.model}</label>
      <ModelSelect tutor={tutor} disabled={disabled} disabledReason={disabledReason} models={listed} statusOf={statusOf} grouped />
      <output className={`mt-1 block ${NOTE}`} aria-live="polite" data-testid="tutor-model-matches">
        {t.modelMatches(matches.length, tutor.availableModels.length)}
      </output>
    </details>
  );
}

/** `Automatic`, the recommended models and a model chosen from the full list, as one group of radio buttons (ADR 0014). */
function RecommendedModels({ tutor, labelClass, disabled, disabledReason, statusOf }: ModelFieldProps & { readonly statusOf: StatusOf }) {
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
        <div id={`${group}-${value}-details`} className={`break-words ${NOTE}`}>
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
      name && model,
    ]);
  };
  const chosenStatus = statusOf.get(tutor.selectedModel);
  return (
    <fieldset data-testid="tutor-model-recommendations">
      <legend className={labelClass}>{t.modelChoice}</legend>
      <div className="mt-1 flex flex-col gap-2">
        {row("auto", t.automaticRecommended, automatic?.model
          ? [t.automaticUses(automatic.model), costText(statusOf.get(automatic.model))]
          : [automatic ? t.automaticNone : undefined])}
        {recommended.map(recommendation)}
        {chosenElsewhere && row(
          tutor.selectedModel,
          `${tutor.selectedModel}${modelSuffix(chosenStatus, t)}`,
          [t.chosenFromList, costText(chosenStatus)],
          <p>{t.notCompared}</p>,
        )}
      </div>
      {nothingChecked(tutor) && (
        <p className="mt-2 text-ui-sm text-status-warning" role="note" data-testid="tutor-no-recommendation">{t.noRecommendation}</p>
      )}
    </fieldset>
  );
}

/** The model choice with what `Automatic` would ask, the check of a chosen model and the model of the last answer. */
export function TutorModelField({ tutor, serverMissing, labelClass }: {
  readonly tutor: TutorPanelState;
  readonly serverMissing: boolean;
  readonly labelClass: string;
}) {
  const t = useTutorStrings();
  const automatic = tutor.automaticPreview;
  const statusOf = new Map((tutor.modelStatus ?? []).map((status) => [status.model, status] as const));
  const hasCosts = (tutor.modelStatus ?? []).some(({ usdPer100Requests }) => usdPer100Requests !== undefined);
  const field = {
    tutor,
    labelClass,
    statusOf,
    disabled: tutor.modelsLoading || serverMissing,
    disabledReason: serverMissing ? t.panel.serverRequired : undefined,
  };
  return (
    <div>
      {tutor.availableModels.length >= LONG_LIST ? (
        <>
          <RecommendedModels {...field} />
          <AllModels {...field} />
        </>
      ) : (
        <>
          <label htmlFor="tutor-model" className={labelClass}>{t.settings.model}</label>
          <ModelSelect {...field} models={tutor.availableModels} />
        </>
      )}
      {hasCosts && <p className={`mt-1 ${NOTE}`} data-testid="tutor-model-cost-note">{t.settings.modelCost.note}</p>}
      {tutor.selectedModel === "auto" && automatic?.model && automatic.substitute && (
        <p className={`mt-1 ${NOTE}`} data-testid="tutor-automatic-substitute">{t.settings.automaticSubstituteNote}</p>
      )}
      {tutor.modelCheck && tutor.selectedModel !== "auto" && (
        <TutorModelCheckSection
          model={tutor.selectedModel}
          result={statusOf.get(tutor.selectedModel)?.check}
          check={tutor.modelCheck}
          disabled={field.disabled}
        />
      )}
      {tutor.lastUsedModel && (
        <p className={`mt-1 ${NOTE}`} data-testid="tutor-model-in-use">
          {t.settings.lastAnswerFrom(tutor.lastUsedModel)}
          {tutor.lastAnswerSubstitute ? t.settings.substituteAnswer : ""}
          {tutor.selectedModel === "auto" ? t.settings.chosenByAutomatic : ""}
        </p>
      )}
    </div>
  );
}
