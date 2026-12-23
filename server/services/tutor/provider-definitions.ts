import type { TutorProviderId } from "@shared/tutor-providers";
import { config } from "../../config";

/**
 * What the server knows about a Tutor provider (ADR 0013). The list ships with UnoSim: it decides where keys and
 * sketches are sent, so neither a browser nor the examples repository can add to it.
 */
export interface TutorProviderDefinition {
  readonly id: TutorProviderId;
  /** The base URL of the OpenAI-compatible API, without a trailing slash. */
  readonly baseUrl: string;
}

/** The default provider; `UNOSIM_LLM_BASE_URL` overrides its address only. */
export const KICONNECT_PROVIDER: TutorProviderDefinition = {
  id: "kiconnect",
  baseUrl: config.tutor.baseUrl,
};
