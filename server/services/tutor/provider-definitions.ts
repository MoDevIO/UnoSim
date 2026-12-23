import { type TutorProviderId, type TutorProviderInfo } from "@shared/tutor-providers";
import { config } from "../../config";

/**
 * What the server knows about a Tutor provider (ADR 0013). The list ships with UnoSim: it decides where keys and
 * sketches are sent, so neither a browser nor the examples repository can add to it. The optional fields are
 * deviations from the OpenAI-compatible API as KI:connect offers it.
 */
export interface TutorProviderDefinition {
  readonly id: TutorProviderId;
  /** The base URL of the OpenAI-compatible API, without a trailing slash. */
  readonly baseUrl: string;
  /** The provider refuses or ignores a temperature, so none is sent. */
  readonly omitTemperature?: true;
  /** The model list comes in pages of this size (`limit`, `after_id`, `has_more`). */
  readonly modelPageSize?: number;
  /** The model list is public, so the key is checked with a request to this path first. */
  readonly keyCheckPath?: string;
  /** The model list answers an invalid key with HTTP 400 instead of 401. */
  readonly invalidKeyIsBadRequest?: true;
  /** The model list names prices in US dollars per token, so the server can estimate costs (ADR 0014). */
  readonly listsPrices?: true;
  /** How the provider says that an account has no credit, besides HTTP 402. */
  readonly noCredit?: { readonly status: number; readonly text: string };
  /** Listed models that cannot answer a chat request, besides the ones every provider's list is cleared of. */
  readonly notForChat?: RegExp;
}

/** A provider of the list that ships with UnoSim. */
interface TutorProviderEntry extends TutorProviderDefinition, TutorProviderInfo {
  /** Offered to learners: only after a passed probe with a real key (`npm run tutor:probe -- --provider <id>`). */
  readonly released: boolean;
}

/** The default provider; `UNOSIM_LLM_BASE_URL` overrides its address only. */
export const KICONNECT_PROVIDER: TutorProviderEntry = {
  id: "kiconnect",
  name: "KI:connect.nrw",
  // Read when it is used: a copy made while the module loads would miss a later change of the configuration.
  get baseUrl() {
    return config.tutor.baseUrl;
  },
  termsUrl: "https://kiconnect.nrw",
  released: true,
};

const PROVIDERS: readonly TutorProviderEntry[] = [
  KICONNECT_PROVIDER,
  {
    id: "openai",
    name: "OpenAI",
    baseUrl: "https://api.openai.com/v1",
    termsUrl: "https://openai.com/policies/services-agreement/",
    noCredit: { status: 429, text: "insufficient_quota" },
    notForChat: /dall-e|image|sora|moderation|realtime|audio|transcribe|babbage|davinci|instruct|codex|computer-use|deep-research/i,
    released: false,
  },
  {
    id: "gemini",
    name: "Google Gemini",
    baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
    termsUrl: "https://ai.google.dev/gemini-api/terms",
    invalidKeyIsBadRequest: true,
    notForChat: /image|veo|lyria|aqa|live|audio|robotics|computer-use|deep-research/i,
    released: false,
  },
  {
    id: "anthropic",
    name: "Anthropic",
    baseUrl: "https://api.anthropic.com/v1",
    termsUrl: "https://www.anthropic.com/legal/commercial-terms",
    omitTemperature: true,
    modelPageSize: 1_000,
    noCredit: { status: 400, text: "credit balance is too low" },
    released: false,
  },
  {
    id: "mistral",
    name: "Mistral",
    baseUrl: "https://api.mistral.ai/v1",
    termsUrl: "https://legal.mistral.ai/terms",
    notForChat: /moderation|ocr|voxtral|transcribe/i,
    released: false,
  },
  {
    id: "openrouter",
    name: "OpenRouter",
    baseUrl: "https://openrouter.ai/api/v1",
    termsUrl: "https://openrouter.ai/terms",
    keyCheckPath: "/key",
    listsPrices: true,
    broker: true,
    // Besides media models: batch variants answer later, and a router picks another model for each request.
    notForChat: /:batch$|image|banana|lyria|audio|voxtral|guard|^openrouter\/|-router$/i,
    released: true,
  },
];

/** Any provider of the list, released or not; for the operator's probe, never for a learner's request. */
export function knownTutorProvider(id: string): TutorProviderEntry | undefined {
  return PROVIDERS.find((provider) => provider.id === id);
}

/** The released providers, limited by `UNOSIM_TUTOR_PROVIDERS`; a list without any of them stops the start. */
export function offeredTutorProviders(allowed: readonly TutorProviderId[] | undefined = config.tutor.providers): readonly TutorProviderEntry[] {
  const offered = PROVIDERS.filter(({ id, released }) => released && (allowed === undefined || allowed.includes(id)));
  if (offered.length === 0) throw new Error("Invalid UNOSIM_TUTOR_PROVIDERS: it names no provider this version offers");
  return offered;
}

/** The part of a provider entry the browser needs. */
export function tutorProviderInfo({ id, name, termsUrl, broker }: TutorProviderEntry): TutorProviderInfo {
  return { id, name, termsUrl, ...(broker ? { broker } : {}) };
}
