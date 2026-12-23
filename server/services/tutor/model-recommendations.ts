import {
  MAX_TUTOR_RECOMMENDATIONS,
  type TutorModelRecommendation,
  type TutorModelStatus,
} from "@shared/tutor";
import type { CuratedModelEntry } from "./curated-models";

/**
 * The models the settings recommend (ADR 0014, points 3 and 5): first those a person recommends, approved before
 * fallback, then models that passed the check on this instance, in the provider's order. `statuses` holds only
 * models the provider lists. A model that failed the check is left out; an excluded one has the role `other`.
 */
export function recommendedModels(
  statuses: readonly TutorModelStatus[],
  entries: readonly CuratedModelEntry[],
): readonly TutorModelRecommendation[] {
  const statusOf = new Map(statuses.map((status) => [status.model, status] as const));
  const curated = (["approved", "fallback"] as const).flatMap((tier) => entries.flatMap(({ model, recommend }) => {
    const status = statusOf.get(model);
    if (!recommend || status?.role !== tier || status.check?.passed === false) return [];
    return [{ model, evidence: tier, ...recommend }];
  }));
  const checked = statuses
    .filter(({ role }) => role === "checked")
    .map(({ model }) => ({ model, evidence: "checked" as const }));
  return [...curated, ...checked].slice(0, MAX_TUTOR_RECOMMENDATIONS);
}
