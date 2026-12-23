/** The Tutor providers UnoSim knows (ADR 0013). Which of them a server offers is in `GET /api/config`. */
export const TUTOR_PROVIDER_IDS = ["kiconnect", "openai", "gemini", "anthropic", "mistral", "openrouter"] as const;
export type TutorProviderId = (typeof TUTOR_PROVIDER_IDS)[number];

export function isTutorProviderId(value: unknown): value is TutorProviderId {
  return (TUTOR_PROVIDER_IDS as readonly unknown[]).includes(value);
}

/** The provider of a request that names none, as every client sent it before ADR 0013. */
export const DEFAULT_TUTOR_PROVIDER: TutorProviderId = "kiconnect";

/** What the browser is told about an offered provider. */
export interface TutorProviderInfo {
  readonly id: TutorProviderId;
  readonly name: string;
  /** The provider's terms of use. */
  readonly termsUrl: string;
  /** The provider passes requests on to other companies. */
  readonly broker?: true;
}
