import { z } from "@shared/zod";

/**
 * Tokens of a typical Tutor request, for the cost shown to learners (ADR 0014). Measured on 2026-12-23 with the
 * basic check at OpenRouter: 2,900 to 6,000 tokens in and 660 to 1,700 out, most of the latter reasoning. The
 * real cost of a model that reasons at length can be several times the estimate.
 */
const TYPICAL_REQUEST = { inputTokens: 3_000, outputTokens: 1_000 } as const;
const REQUESTS = 100;

/** A price as a decimal text in US dollars, per token or per request. */
const priceSchema = z.string().check(z.regex(/^\d{1,6}(?:\.\d{1,30})?$/));
const pricedModelSchema = z.object({
  pricing: z.object({ prompt: priceSchema, completion: priceSchema, request: z.optional(priceSchema) }),
});

/** Estimated US dollars for 100 typical Tutor requests; undefined when the list entry names no usable price. */
export function usdPer100Requests(listEntry: unknown): number | undefined {
  const parsed = pricedModelSchema.safeParse(listEntry);
  if (!parsed.success) return undefined;
  const { prompt, completion, request = "0" } = parsed.data.pricing;
  const perRequest = Number(prompt) * TYPICAL_REQUEST.inputTokens
    + Number(completion) * TYPICAL_REQUEST.outputTokens
    + Number(request);
  // Enough digits for the smallest prices, without the noise of binary fractions.
  return Number((perRequest * REQUESTS).toPrecision(3));
}
