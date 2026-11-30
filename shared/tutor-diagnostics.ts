import { z } from "./zod";
import { boundedArray } from "./bounded-array";

export const TUTOR_DIAGNOSTIC_LIMITS = { events: 64, envelopeBytes: 32_768, eventBytes: 2_048 } as const;
export { describeTutorDiagnostic } from "./tutor-diagnostic-description";
import { TUTOR_DIAGNOSTIC_STAGES, TUTOR_DIAGNOSTIC_OUTCOMES, TUTOR_DIAGNOSTIC_REASONS } from "./tutor-diagnostic-vocabulary";
const smallNumber = z.number().check(z.int(), z.gte(0), z.lte(1_000_000_000));
const model = z.string().check(z.minLength(1), z.maxLength(128), z.regex(/^[A-Za-z0-9][A-Za-z0-9_.:/-]*$/));
export const diagnosticBytes = (value: unknown): number => new TextEncoder().encode(JSON.stringify(value)).length;

export const tutorDiagnosticEventSchema = z.strictObject({
  version: z.literal(1), traceId: z.uuid(), requestId: z.uuid(), sequence: smallNumber,
  timestamp: z.iso.datetime(), origin: z.enum(["provider", "service", "frontend", "renderer"]),
  operation: z.enum(["question", "answer", "support", "models"]),
  stage: z.enum(TUTOR_DIAGNOSTIC_STAGES), outcome: z.enum(TUTOR_DIAGNOSTIC_OUTCOMES),
  reason: z.optional(z.enum(TUTOR_DIAGNOSTIC_REASONS)),
  diagramId: z.optional(z.uuid()), diagramType: z.optional(z.enum(["flowchart", "graph", "stateDiagram-v2", "sequenceDiagram", "unknown"])),
  providerAttempt: z.optional(smallNumber), statusCode: z.optional(z.number().check(z.int(), z.gte(100), z.lte(599))),
  durationMs: z.optional(smallNumber), chars: z.optional(smallNumber), nodes: z.optional(smallNumber), edges: z.optional(smallNumber),
  modelRequested: z.optional(model), modelReturned: z.optional(model),
  source: z.optional(z.enum(["provider", "planner", "application-fallback", "support-cache"])),
  graphicsProfile: z.optional(z.literal("uml1-classic-v1")),
  umlKind: z.optional(z.enum(["activity", "class", "sequence"])),
  bytes: z.optional(smallNumber), width: z.optional(z.number().check(
    z.positive(),
    z.lte(2400),
  )), height: z.optional(z.number().check(z.positive(), z.lte(4000))),
  dropped: z.optional(smallNumber),
}).check(z.refine((event) => diagnosticBytes(event) <= TUTOR_DIAGNOSTIC_LIMITS.eventBytes));
export type TutorDiagnosticEvent = z.infer<typeof tutorDiagnosticEventSchema>;
export type TutorDiagnosticData = Omit<TutorDiagnosticEvent, "version" | "traceId" | "requestId" | "sequence" | "timestamp" | "operation">;

const OPERATION_BY_PATH_SUFFIX: ReadonlyArray<readonly [string, TutorDiagnosticEvent["operation"]]> = [
  ["/models", "models"], ["/dialog", "answer"], ["/support", "support"],
];

/** The Tutor endpoint a request path addresses; everything else asks for a question. */
export function tutorDiagnosticOperation(path: string): TutorDiagnosticEvent["operation"] {
  return OPERATION_BY_PATH_SUFFIX.find(([suffix]) => path.endsWith(suffix))?.[1] ?? "question";
}

export const tutorDiagnosticEnvelopeSchema = z.strictObject({
  version: z.literal(1), traceId: z.uuid(), requestId: z.uuid(),
  events: boundedArray(tutorDiagnosticEventSchema, TUTOR_DIAGNOSTIC_LIMITS.events), truncated: smallNumber,
}).check(z.superRefine((envelope, ctx) => {
  if (diagnosticBytes(envelope) > TUTOR_DIAGNOSTIC_LIMITS.envelopeBytes || envelope.events.some((event, index) =>
    event.traceId !== envelope.traceId || event.requestId !== envelope.requestId || (index > 0 && event.sequence <= envelope.events[index - 1].sequence))) {
    ctx.addIssue({ code: "custom", message: "Invalid diagnostic envelope" });
  }
}));
export type TutorDiagnosticEnvelope = z.infer<typeof tutorDiagnosticEnvelopeSchema>;

