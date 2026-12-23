import type { TutorAutomaticPreview, TutorContentResult, TutorModelStatus } from "@shared/tutor";
import type { CuratedModelEntry } from "./curated-models";

export interface LLMProviderRequest {
  /** Called after alias/automatic selection with the callable ID actually sent, not response metadata. */
  readonly onModelSelected?: (model: string) => void;
  readonly model: string;
  readonly systemPrompt: string;
  readonly userPrompt: string;
}

export interface ProviderQuestionResult {
  /** Untrusted model proposal, isolated from valid learning content. */
  readonly diagramProposal?: unknown;
  readonly model: string;
  readonly result: TutorContentResult;
  /** `Automatic` fell back to a curated substitute model (tier `fallback`, ADR 0012 E1). */
  readonly substitute?: true;
}

export interface StructuredLLMProviderRequest {
  readonly model: string;
  readonly systemPrompt: string;
  readonly userPrompt: string;
  readonly temperature: number;
}

export interface ProviderStructuredResult {
  readonly model: string | undefined;
  readonly result: unknown;
}

export interface StructuredLLMProvider {
  generateStructuredResponse(
    request: StructuredLLMProviderRequest,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ProviderStructuredResult>;
}

export type TutorProviderErrorKind =
  | "credential-invalid"
  | "provider-unavailable"
  | "provider-timeout"
  | "rate-limited"
  /** The key is valid, but its account has no credit; waiting or another model does not help. */
  | "credit-exhausted"
  | "model-unavailable"
  /** `Automatic` has no approved model the provider offers; a manual choice still works. */
  | "auto-model-unavailable"
  /** The provider refused the request to this model (HTTP 400/422): an unsupported parameter or no chat model. */
  | "model-rejected-request"
  | "invalid-response";

export class TutorProviderError extends Error {
  constructor(
    readonly kind: TutorProviderErrorKind,
    readonly retryAfter?: number,
    /** For `model-rejected-request`: the only temperature the provider said the model supports, if it named one. */
    readonly supportedTemperature?: number,
  ) {
    super(kind);
    this.name = "TutorProviderError";
  }
}

export interface LLMProvider {
  listModels(credential: string, signal?: AbortSignal): Promise<readonly string[]>;
  generateLearningQuestion(
    request: LLMProviderRequest,
    credential: string,
    signal?: AbortSignal,
  ): Promise<ProviderQuestionResult>;
  /** The role and health of each listed model and the model `Automatic` would ask next; providers without a catalog omit it. */
  modelStatus?(listed: readonly string[], credential: string): ProviderModelStatus;
}

export interface ProviderModelStatus {
  readonly models: readonly TutorModelStatus[];
  readonly automatic: TutorAutomaticPreview;
  /** The curated entries a person recommends to learners (ADR 0014); absent when there is none. */
  readonly recommendable?: readonly CuratedModelEntry[];
}
