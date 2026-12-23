import { DEFAULT_TUTOR_PROVIDER, type TutorProviderId } from "@shared/tutor-providers";
import { NO_CURATED_MODELS } from "./curated-models";
import { KiconnectProvider } from "./kiconnect-provider";
import { ModelCatalog } from "./model-catalog";
import type { LearnedTemperatures } from "./model-profile";
import type { TutorProviderDefinition } from "./provider-definitions";
import type { TutorService } from "./tutor-service";
import { createTutorService } from "./tutor-service-factory";

interface ProviderFacts {
  readonly catalog: ModelCatalog;
  readonly temperatures: LearnedTemperatures;
}

/**
 * The Tutor services of the providers besides KI:connect (ADR 0013). Each has its own learned facts, and the
 * curated model list, which was checked against KI:connect, applies to none of them.
 */
export class OtherTutorProviders {
  private readonly services = new Map<TutorProviderId, TutorService>();
  /** What was learned about the models of each provider; the model catalog store keeps it across restarts. */
  readonly facts: ReadonlyMap<string, ProviderFacts>;

  constructor(definitions: readonly TutorProviderDefinition[]) {
    const facts = new Map<string, ProviderFacts>();
    for (const definition of definitions) {
      if (definition.id === DEFAULT_TUTOR_PROVIDER) continue;
      const learned: ProviderFacts = { catalog: new ModelCatalog(), temperatures: new Map() };
      facts.set(definition.id, learned);
      this.services.set(definition.id, createTutorService(
        new KiconnectProvider(learned.catalog, NO_CURATED_MODELS, undefined, { definition, temperatures: learned.temperatures }),
      ));
    }
    this.facts = facts;
  }

  serviceFor(id: TutorProviderId): TutorService | undefined {
    return this.services.get(id);
  }
}
