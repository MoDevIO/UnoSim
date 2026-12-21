import { z } from "@shared/zod";
import {
  examplesManifestSchema,
  manifestExampleSchema,
  validateManifestReferences,
  type ExamplesManifestCore,
} from "../examples/examples-schema";
import { boundedArray } from "@shared/bounded-array";
import { projectLibrariesSchema } from "@shared/libraries";

const SAFE_ID = /^[a-z][a-z0-9-]{0,63}$/;
/** v2 entries may carry library requirements; v1 entries may not (they would be dropped silently by v1 readers). */
const v2ManifestExampleSchema = z.strictObject({ ...manifestExampleSchema.shape, libraries: z.optional(projectLibrariesSchema) });

export const tutorDescriptorSchema = z.strictObject({
  manifest: z.literal("tutor/manifest.yaml"),
});

export type TutorDescriptor = z.infer<typeof tutorDescriptorSchema>;

export const courseContentTopicEntrySchema = z.strictObject({
  id: z.string().check(z.regex(SAFE_ID)),
  path: z.string().check(z.regex(/^tutor\/topics\/[a-z][a-z0-9-]{0,63}\.yaml$/)),
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/i)),
});

export const courseContentStrategyEntrySchema = z.strictObject({
  id: z.string().check(z.regex(SAFE_ID)),
  path: z.string().check(z.regex(/^tutor\/strategies\/[a-z][a-z0-9-]{0,63}\.yaml$/)),
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/i)),
});

/** Aspect files of the aspect flow (Tutor concept, stage 2); a repository without them keeps the Topic catalog. */
const courseContentAspectEntrySchema = z.strictObject({
  id: z.string().check(z.regex(SAFE_ID)),
  path: z.string().check(z.regex(/^tutor\/aspects\/[a-z][a-z0-9-]{0,63}\.yaml$/)),
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/i)),
});

/** The curated Tutor model list (ADR 0012); only the configured default source's file is ever used. */
const courseContentModelsEntrySchema = z.strictObject({
  path: z.literal("tutor/models.yaml"),
  sha256: z.string().check(z.regex(/^[a-f0-9]{64}$/i)),
});

const tutorManifestV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  defaultStrategy: z.optional(z.string().check(z.regex(SAFE_ID))),
  topics: boundedArray(courseContentTopicEntrySchema, 64),
  strategies: boundedArray(courseContentStrategyEntrySchema, 64),
  aspects: z.optional(boundedArray(courseContentAspectEntrySchema, 16)),
  models: z.optional(courseContentModelsEntrySchema),
});

const phaseStrategiesSchema = z.strictObject({
  deepen: z.optional(z.string().check(z.regex(SAFE_ID))),
  expand: z.optional(z.string().check(z.regex(SAFE_ID))),
});

const tutorManifestV2Schema = z.strictObject({
  schemaVersion: z.literal(2),
  defaultStrategy: z.optional(z.string().check(z.regex(SAFE_ID))),
  topics: boundedArray(courseContentTopicEntrySchema, 64),
  strategies: boundedArray(courseContentStrategyEntrySchema, 64),
  aspects: z.optional(boundedArray(courseContentAspectEntrySchema, 16)),
  models: z.optional(courseContentModelsEntrySchema),
  phaseStrategies: z.optional(phaseStrategiesSchema),
});

export const courseContentTutorManifestSchema = z.union([tutorManifestV1Schema, tutorManifestV2Schema]);

export type CourseContentTutorManifest = z.infer<typeof courseContentTutorManifestSchema>;

type InvalidCapability = { readonly status: "invalid"; readonly reason: string };

export type CourseContentValidation = {
  readonly examples:
    | { readonly status: "valid"; readonly manifest: ExamplesManifestCore }
    | InvalidCapability;
  readonly tutor:
    | { readonly status: "absent" }
    | {
      readonly status: "valid";
      readonly descriptor: TutorDescriptor;
    }
    | InvalidCapability;
};

export function parseCourseContentManifest(input: unknown): CourseContentValidation {
  const raw = asRecord(input);
  const rawExamples = Array.isArray(raw?.examples) ? raw.examples : undefined;
  const examples = parseExamplesCapability(input, raw, rawExamples);
  const hasTutorRoot = raw !== undefined && hasOwn(raw, "tutor");
  const tutor = parseTutorCapability(raw, hasTutorRoot);
  return { examples, tutor };
}

function parseExamplesCapability(
  input: unknown,
  raw: Record<string, unknown> | undefined,
  rawExamples: unknown[] | undefined,
): CourseContentValidation["examples"] {
  // Checked before the v1 schema, which would strip the field (SSOT Libraries §8.3).
  if (raw?.schemaVersion === 1 && rawExamples?.some(namesLibraries)) {
    return { status: "invalid", reason: "Library requirements need manifest schema version 2" };
  }
  const coreInput = raw === undefined ? input : withoutTutorData(raw, rawExamples);
  const coreParsed = courseContentCoreSchema.safeParse(coreInput);
  if (!coreParsed.success) return { status: "invalid", reason: "External Examples manifest is invalid" };
  try {
    validateManifestReferences(coreParsed.data);
    return { status: "valid", manifest: coreParsed.data };
  } catch {
    return { status: "invalid", reason: "External Examples snapshot is invalid" };
  }
}

function parseTutorCapability(
  raw: Record<string, unknown> | undefined,
  hasTutorCapability: boolean,
): CourseContentValidation["tutor"] {
  if (!hasTutorCapability) return { status: "absent" };
  if (raw?.schemaVersion !== 2) {
    return { status: "invalid", reason: "Tutor capability requires schema version 2" };
  }
  const descriptor = tutorDescriptorSchema.safeParse(raw.tutor);
  if (!descriptor.success) return { status: "invalid", reason: "Tutor descriptor is invalid" };
  return { status: "valid", descriptor: descriptor.data };
}

const courseContentCoreSchema = z.union([
  examplesManifestSchema,
  z.strictObject({
    schemaVersion: z.literal(2),
    repository: z.optional(z.string().check(z.maxLength(256))),
    ref: z.optional(z.string().check(z.maxLength(128))),
    examples: boundedArray(v2ManifestExampleSchema, 1000),
  }),
]);

function namesLibraries(entry: unknown): boolean {
  const record = asRecord(entry);
  return record !== undefined && hasOwn(record, "libraries");
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : undefined;
}

function hasOwn(value: Record<string, unknown>, key: string): boolean {
  return Reflect.getOwnPropertyDescriptor(value, key) !== undefined;
}

function withoutTutorData(raw: Record<string, unknown>, _rawExamples: unknown[] | undefined): Record<string, unknown> {
  const { tutor: _tutor, ...core } = raw;
  return core;
}
