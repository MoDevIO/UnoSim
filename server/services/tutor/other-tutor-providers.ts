import { DEFAULT_TUTOR_PROVIDER, type TutorProviderId } from "@shared/tutor-providers";
import { NO_CURATED_MODELS, withCheckedModels, type CuratedModelView } from "./curated-models";
import { KiconnectProvider } from "./kiconnect-provider";
import { ModelCatalog } from "./model-catalog";
import { ModelCheckStore } from "./model-check-store";
import type { LearnedTemperatures } from "./model-profile";
import type { TutorProviderDefinition } from "./provider-definitions";
import type { TutorService } from "./tutor-service";
import { createTutorService } from "./tutor-service-factory";

interface ProviderFacts {
  readonly catalog: ModelCatalog;
  readonly temperatures: LearnedTemperatures;
}

/**
 * The Tutor services of the providers besides KI:connect (ADR 0013). Each has its own learned facts and its own
 * entries of the curated model list, because an approval holds for one provider only (ADR 0014). After them
 * `Automatic` has the models that passed the check there.
 */
export class OtherTutorProviders {
  private readonly services = new Map<TutorProviderId, TutorService>();
  /** What was learned about the models of each provider; the model catalog store keeps it across restarts. */
  readonly facts: ReadonlyMap<string, ProviderFacts>;

  constructor(
    definitions: readonly TutorProviderDefinition[],
    modelChecks: ModelCheckStore = new ModelCheckStore(),
    curatedFor: (provider: TutorProviderId) => CuratedModelView = () => NO_CURATED_MODELS,
  ) {
    const facts = new Map<string, ProviderFacts>();
    for (const definition of definitions) {
      if (definition.id === DEFAULT_TUTOR_PROVIDER) continue;
      const learned: ProviderFacts = { catalog: new ModelCatalog(), temperatures: new Map() };
      facts.set(definition.id, learned);
      const models = withCheckedModels(curatedFor(definition.id), (model) => modelChecks.hasPassed(definition.id, model));
      this.services.set(definition.id, createTutorService(
        new KiconnectProvider(learned.catalog, models, undefined, { definition, temperatures: learned.temperatures }),
      ));
    }
    this.facts = facts;
  }

  serviceFor(id: TutorProviderId): TutorService | undefined {
    return this.services.get(id);
  }
}
