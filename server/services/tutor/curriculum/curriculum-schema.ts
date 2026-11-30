import { z } from "@shared/zod";
import { boundedArray } from "@shared/bounded-array";
import { codeContainsLine, referenceAnswerSchema, type ReferenceAnswer } from "./reference-answer";

const SAFE_ID = /^[a-z][a-z0-9-]{0,63}$/;

const hasControlCharacters = (value: string): boolean => {
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    if ((code <= 8) || code === 11 || code === 12 || (code >= 14 && code <= 31) || code === 127) return true;
  }
  return false;
};

const boundedText = (max: number) => z.string().check(
  z.trim(),
  z.minLength(1),
  z.maxLength(max),
  z.refine((value) => !hasControlCharacters(value), "Control characters are not allowed"),
  z.refine((value) => !/https?:\/\//i.test(value), "URLs are not allowed in curriculum text"),
);

const idSchema = z.string().check(z.regex(SAFE_ID));
export const questionKindSchema = z.enum(["recall", "concept", "application", "prediction", "transfer"]);
const strategySchema = z.enum(["concrete-model", "smaller-subproblem", "perspective-change", "prerequisite"]);
const factKindSchema = z.enum(["type-used", "array-declared", "serial-call"]);

export const factRequirementSchema = z.strictObject({
  fact: factKindSchema,
  values: z.optional(boundedArray(boundedText(64), 12)),
  elementTypes: z.optional(boundedArray(boundedText(64), 12)),
}).check(z.refine(
  (value) => value.values !== undefined || value.elementTypes !== undefined || value.fact === "array-declared",
  "Fact requirements need a bounded value selector",
));

const activationSchema = z.strictObject({
  any: boundedArray(factRequirementSchema, 16, 1),
});

const difficultyRangeSchema = z.tuple([
  z.number().check(z.int(), z.gte(1), z.lte(100)),
  z.number().check(z.int(), z.gte(1), z.lte(100)),
]).check(z.refine(([min, max]) => min <= max, "Difficulty range must be ordered"));

const misconceptionSchema = z.strictObject({
  id: idSchema,
  description: boundedText(500),
});

const indicatorSchema = z.strictObject({
  id: idSchema,
  description: boundedText(500),
});

const masterySchema = z.strictObject({
  minimumSuccessfulProbes: z.number().check(z.int(), z.gte(1), z.lte(10)),
  successRatingAtLeast: z.number().check(z.int(), z.gte(3), z.lte(5)),
  requiredIndicators: boundedArray(idSchema, 12, 1),
  minimumDistinctQuestionKinds: z.number().check(z.int(), z.gte(1), z.lte(5)),
  recentWeakAnswersAllowed: z.number().check(z.int(), z.gte(0), z.lte(3)),
});

const conceptSchema = z.strictObject({
  id: idSchema,
  title: boundedText(160),
  objective: boundedText(1_000),
  prerequisites: boundedArray(idSchema, 8),
  difficulty: z.strictObject({
    entry: difficultyRangeSchema,
    transfer: difficultyRangeSchema,
  }),
  misconceptions: boundedArray(misconceptionSchema, 16),
  indicators: boundedArray(indicatorSchema, 12, 1),
  mastery: masterySchema,
});

const questionFields = {
  id: idSchema,
  concept: idSchema,
  indicator: idSchema,
  kind: questionKindSchema,
  difficulty: difficultyRangeSchema,
  requires: boundedArray(factRequirementSchema, 8, 1),
  text: z.optional(boundedText(1_000)),
  template: z.optional(boundedText(1_000)),
  slots: z.optional(boundedArray(idSchema, 8)),
};

function checkQuestionText(value: { readonly text?: string; readonly template?: string; readonly slots?: readonly string[] }, context: z.core.$RefinementCtx): void {
  if ((value.text === undefined) === (value.template === undefined)) {
    context.addIssue({ code: "custom", message: "Exactly one of text or template is required" });
  }
  if (value.template === undefined && value.slots !== undefined) {
    context.addIssue({ code: "custom", message: "Slots require a template" });
  }
}

const questionSchema = z.strictObject(questionFields).check(z.superRefine(checkQuestionText));

/** Schema version 3 adds a reviewed reference answer (CourseContent SSOT 6.4); a template question has none. */
const questionV3Schema = z.strictObject({ ...questionFields, reference: z.optional(referenceAnswerSchema) }).check(
  z.superRefine((value, context) => {
    checkQuestionText(value, context);
    if (value.reference !== undefined && value.template !== undefined) {
      context.addIssue({ code: "custom", path: ["reference"], message: "A reference answer requires a fixed question text" });
    }
    checkReviewedCode(value.reference, context);
  }),
);

/** A Topic reference names the complete program it was reviewed for, and its code lines are part of it (review N1). */
function checkReviewedCode(reference: ReferenceAnswer | undefined, context: z.core.$RefinementCtx): void {
  if (reference === undefined) return;
  const reviewed = reference.reviewedCode;
  if (reviewed === undefined) {
    context.addIssue({ code: "custom", path: ["reference", "reviewedCode"], message: "A Topic reference requires reviewedCode" });
    return;
  }
  if (!reference.requiresCode.every((line) => codeContainsLine(reviewed, line))) {
    context.addIssue({ code: "custom", path: ["reference", "requiresCode"], message: "requiresCode must be part of reviewedCode" });
  }
}

const scaffoldSchema = z.strictObject({
  id: idSchema,
  forConcept: idSchema,
  strategy: strategySchema,
  level: z.number().check(z.int(), z.gte(1), z.lte(3)),
  hint: boundedText(700),
  nextQuestion: idSchema,
  targetConcept: z.optional(idSchema),
});

const progressionSchema = z.strictObject({
  entryConcepts: boundedArray(idSchema, 8, 1),
  preferredOrder: boundedArray(idSchema, 32, 1),
  onRating: z.strictObject({
    "1-2": z.literal("remediate"),
    "3": z.literal("clarify-same-indicator"),
    "4": z.literal("probe-missing-indicator"),
    "5": z.literal("evaluate-mastery-and-advance"),
  }),
});

const deepeningSchema = z.strictObject({
  minimumSuccessfulProbes: z.number().check(z.int(), z.gte(1), z.lte(10)),
  successRatingAtLeast: z.number().check(z.int(), z.gte(3), z.lte(5)),
  requiredQuestionKinds: boundedArray(z.enum(["application", "prediction", "transfer"]), 3, 1),
  recentWeakAnswersAllowed: z.number().check(z.int(), z.gte(0), z.lte(3)),
}).check(z.superRefine((value, context) => {
  if (new Set(value.requiredQuestionKinds).size !== value.requiredQuestionKinds.length) {
    context.addIssue({ code: "custom", path: ["requiredQuestionKinds"], message: "Deepening question kinds must be unique" });
  }
}));

const topicExtensionSchema = z.strictObject({
  topic: idSchema,
  objective: boundedText(500),
});

const curriculumTopicV1Schema = z.strictObject({
  schemaVersion: z.literal(1),
  id: idSchema,
  title: boundedText(160),
  locale: z.string().check(z.regex(/^[a-z]{2}-[A-Z]{2}$/)),
  activation: activationSchema,
  concepts: boundedArray(conceptSchema, 16, 1),
  questions: boundedArray(questionSchema, 64, 1),
  scaffolds: boundedArray(scaffoldSchema, 32),
  progression: progressionSchema,
});

const curriculumTopicV2Schema = z.strictObject({
  schemaVersion: z.literal(2),
  id: idSchema,
  title: boundedText(160),
  locale: z.string().check(z.regex(/^[a-z]{2}-[A-Z]{2}$/)),
  activation: activationSchema,
  concepts: boundedArray(conceptSchema, 16, 1),
  questions: boundedArray(questionSchema, 64, 1),
  scaffolds: boundedArray(scaffoldSchema, 32),
  progression: progressionSchema,
  deepening: z.optional(deepeningSchema),
  extensions: z.optional(boundedArray(topicExtensionSchema, 8)),
});

const curriculumTopicV3Schema = z.strictObject({ ...curriculumTopicV2Schema.shape, schemaVersion: z.literal(3),
  questions: boundedArray(questionV3Schema, 64, 1) });

export const curriculumTopicSchema = z.union([curriculumTopicV1Schema, curriculumTopicV2Schema, curriculumTopicV3Schema]);

export type FactRequirement = z.infer<typeof factRequirementSchema>;
export type CurriculumTopic = z.infer<typeof curriculumTopicSchema>;
export type CurriculumConcept = CurriculumTopic["concepts"][number];
export type CurriculumQuestion = CurriculumTopic["questions"][number];
export type CurriculumScaffold = CurriculumTopic["scaffolds"][number];
export type TopicDeepening = z.infer<typeof deepeningSchema>;

function assertUnique(values: readonly string[], label: string): void {
  if (new Set(values).size !== values.length) throw new Error(`Duplicate ${label}`);
}

function assertAcyclic(concepts: readonly CurriculumConcept[]): void {
  const byId = new Map(concepts.map((concept) => [concept.id, concept]));
  for (const concept of concepts) {
    for (const prerequisite of concept.prerequisites) {
      if (!byId.has(prerequisite)) throw new Error(`Unknown prerequisite: ${prerequisite}`);
    }
  }

  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (id: string): void => {
    if (visiting.has(id)) throw new Error(`Cyclic concept dependency at: ${id}`);
    if (visited.has(id)) return;
    visiting.add(id);
    for (const prerequisite of byId.get(id)?.prerequisites ?? []) visit(prerequisite);
    visiting.delete(id);
    visited.add(id);
  };
  for (const concept of concepts) visit(concept.id);
}

export function validateCurriculumTopic(topic: CurriculumTopic): CurriculumTopic {
  assertUnique(topic.concepts.map((concept) => concept.id), "concept id");
  assertUnique(topic.questions.map((question) => question.id), "question id");
  assertUnique(topic.scaffolds.map((scaffold) => scaffold.id), "scaffold id");
  assertAcyclic(topic.concepts);

  const concepts = new Map(topic.concepts.map((concept) => [concept.id, concept]));
  const questions = new Map(topic.questions.map((question) => [question.id, question]));
  const conceptIndicators = new Map(topic.concepts.map((concept) => [concept.id, new Set(concept.indicators.map((indicator) => indicator.id))]));

  validateQuestions(topic.questions, concepts, conceptIndicators);
  validateMastery(topic.concepts, conceptIndicators);
  validateScaffolds(topic.scaffolds, concepts, new Set(questions.keys()));
  validateProgression(topic.progression, concepts);
  return topic;
}

function validateQuestions(
  questions: readonly CurriculumQuestion[],
  concepts: ReadonlyMap<string, CurriculumConcept>,
  conceptIndicators: ReadonlyMap<string, ReadonlySet<string>>,
): void {
  for (const question of questions) {
    if (!concepts.has(question.concept)) throw new Error(`Question references unknown concept: ${question.id}`);
    if (!conceptIndicators.get(question.concept)?.has(question.indicator)) {
      throw new Error(`Question references unknown indicator: ${question.id}`);
    }
    if (question.template !== undefined) {
      for (const slot of question.slots ?? []) {
        if (!/^([a-z][a-z0-9-]{0,63})$/.test(slot)) throw new Error(`Invalid question slot: ${slot}`);
      }
    }
  }

}

function validateMastery(concepts: readonly CurriculumConcept[], conceptIndicators: ReadonlyMap<string, ReadonlySet<string>>): void {
  for (const concept of concepts) {
    for (const indicator of concept.mastery.requiredIndicators) {
      if (!conceptIndicators.get(concept.id)?.has(indicator)) {
        throw new Error(`Mastery references unknown indicator: ${concept.id}/${indicator}`);
      }
    }
  }

}

function validateScaffolds(
  scaffolds: readonly CurriculumScaffold[],
  concepts: ReadonlyMap<string, CurriculumConcept>,
  questionIds: ReadonlySet<string>,
): void {
  for (const scaffold of scaffolds) {
    if (!concepts.has(scaffold.forConcept)) throw new Error(`Scaffold references unknown concept: ${scaffold.id}`);
    if (!questionIds.has(scaffold.nextQuestion)) throw new Error(`Scaffold references unknown question: ${scaffold.id}`);
    if (scaffold.targetConcept !== undefined && !concepts.has(scaffold.targetConcept)) {
      throw new Error(`Scaffold references unknown target concept: ${scaffold.id}`);
    }
  }

}

function validateProgression(
  progression: CurriculumTopic["progression"],
  concepts: ReadonlyMap<string, CurriculumConcept>,
): void {
  for (const conceptId of [...progression.entryConcepts, ...progression.preferredOrder]) {
    if (!concepts.has(conceptId)) throw new Error(`Progression references unknown concept: ${conceptId}`);
  }
}
