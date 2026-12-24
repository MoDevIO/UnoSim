import type { TutorPanelState } from "@/hooks/use-tutor";
import { useTutorLanguage } from "@/lib/tutor-language";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import type { TutorModelStatus } from "@shared/tutor";
import type { TutorLanguage } from "@shared/tutor-language";

const NUMBER_LOCALES: Readonly<Record<TutorLanguage, string>> = { de: "de-DE", en: "en-US" };

export type StatusOf = ReadonlyMap<string, TutorModelStatus>;

export const statusByModel = ({ modelStatus = [] }: TutorPanelState): StatusOf =>
  new Map(modelStatus.map((status) => [status.model, status] as const));

/** The estimated cost of 100 Tutor requests in words; undefined when the provider names no price. */
export function useCostText(): (status: TutorModelStatus | undefined) => string | undefined {
  const texts = useTutorStrings().settings.modelCost;
  const format = new Intl.NumberFormat(NUMBER_LOCALES[useTutorLanguage()], { style: "currency", currency: "USD" });
  return (status) => {
    const usd = status?.usdPer100Requests;
    if (usd === undefined) return undefined;
    if (usd === 0) return texts.free;
    return usd < 0.01 ? texts.below(format.format(0.01)) : texts.about(format.format(usd));
  };
}

/** The name learners know a model by; the technical ID only where no person has given it one. */
export const modelName = (tutor: TutorPanelState, model: string): string =>
  tutor.recommendedModels?.find((recommended) => recommended.model === model)?.name ?? model;

/** How well a model is known for the Tutor (ADR 0012, 0013, 0014). */
export function modelEvidence(status: TutorModelStatus | undefined): keyof TutorStrings["settings"]["evidence"] {
  if (status && status.role !== "other") return status.role;
  if (!status?.check) return "unchecked";
  return status.check.passed ? "checked" : "failed";
}

export function pausedSuffix(status: TutorModelStatus | undefined, texts: TutorStrings["settings"]): string {
  return status?.health === "cooling-down" ? texts.pausedSuffix : "";
}

/** The model that applies in one line, and what a learner should know about it. */
export function useTutorModelSummary(tutor: TutorPanelState): {
  readonly name: string;
  readonly details: string;
  /** `Automatic` currently asks a substitute model; its own note then stands for the evidence. */
  readonly substitute: boolean;
} {
  const t = useTutorStrings().settings;
  const costText = useCostText();
  const automatic = tutor.automaticPreview;
  const isAutomatic = tutor.selectedModel === "auto";
  const model = isAutomatic ? automatic?.model : tutor.selectedModel;
  if (!model) return { name: t.automatic, details: automatic ? t.automaticNone : "", substitute: false };

  const status = statusByModel(tutor).get(model);
  const substitute = isAutomatic && automatic?.substitute === true;
  const isKnown = !substitute && (status !== undefined || !isAutomatic);
  const evidence = isKnown ? `${t.evidence[modelEvidence(status)]}${pausedSuffix(status, t)}` : undefined;
  const name = modelName(tutor, model);
  return {
    name: isAutomatic ? t.automaticWith(name) : name,
    details: [evidence, costText(status)].filter(Boolean).join(" · "),
    substitute,
  };
}
