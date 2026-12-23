import type { TutorAnswerRating, TutorDialogTurn, TutorDifficulty, TutorFocusProgress } from "@shared/tutor";
import { Logger } from "@shared/logger";
import type { ExampleTutorAnnotation } from "../course-content/embedded-tutor-annotation";
import {
  resolveEffectiveTutorStrategy,
  type EffectiveTutorStrategy,
  type StrategyResolution,
} from "./strategy/effective-tutor-strategy";
import {
  DefaultLearningPlanner,
  buildPlan,
  classifyTopic,
  collectObservations,
  collectUsedQuestionIds,
  findCurriculumQuestion,
  isMastered,
  resolveTurnQuestion,
  type LearningPlanner,
  type Observation,
  type TopicClassification,
} from "./curriculum/learning-planner";
import { buildInlineFocusTopic, INLINE_FOCUS_TOPIC_PREFIX } from "./curriculum/inline-focus-topic";
import { DefaultSketchFactExtractor, type SketchFactExtractor } from "./curriculum/sketch-facts";
import { DefaultTopicMatcher, type TopicMatch, type TopicMatcher } from "./curriculum/topic-matcher";
import type {
  TutorPlan,
  TutorPlanningBlocked,
  TutorPlanningContentContext,
  TutorPlanningExtension,
  TutorPlanningResult,
  TutorExpansionBrief,
  TutorFocusSummary,
  TutorFollowUpPreview,
} from "./tutor-planning";
import {
  appendEvidence,
  cloneTutorProgressionState,
  createTutorProgressionState,
  deepeningCriteria,
  hasMetDeepeningCriteria,
  markExpansionTargetUsed,
  markQuestionLeft,
  markTopicMastered,
  resetTutorProgressionState,
  type DidacticPhase,
  type TutorProgressionState,
} from "./curriculum/progression-state";
import type { CurriculumQuestion, CurriculumTopic } from "./curriculum/curriculum-schema";
import {
  aspectAnsweredPlan, aspectFlowApplies, aspectOffer, aspectFollowupPlan, aspectLeaveQuestion, aspectQuestionGraphic, aspectRetryPlan, aspectStartPlan, type AspectFlowInput,
} from "./curriculum/aspect-flow";
import type { AspectDefinition } from "./curriculum/aspect-schema";
import { inEveryTutorLanguage, tutorServerText } from "./tutor-language";

/**
 * Course Content reaches the adapter only as the context passed into each
 * planning call (the Tutor route supplies the session's pinned context).
 */
export interface CurriculumTutorAdapterDependencies {
  readonly factExtractor?: SketchFactExtractor;
  readonly topicMatcher?: TopicMatcher;
  readonly planner?: LearningPlanner;
}

type TutorFollowupInput = {
  readonly code: string;
  readonly history: readonly TutorDialogTurn[];
  readonly currentQuestion: string;
  readonly rating: Parameters<NonNullable<LearningPlanner["advance"]>>[5];
  readonly difficulty: TutorDifficulty;
  readonly exampleId?: string;
  readonly courseContent?: TutorPlanningContentContext;
  /** In the learning-support cycle the answered focus question stays bound to its focus (R-SUP-3). */
  readonly supportCycle?: boolean;
};

export class CurriculumTutorAdapter implements TutorPlanningExtension {
  private readonly logger = new Logger("CurriculumTutorAdapter");
  private readonly factExtractor: SketchFactExtractor;
  private readonly topicMatcher: TopicMatcher;
  private readonly planner: LearningPlanner;

  constructor(deps: CurriculumTutorAdapterDependencies = {}) {
    this.factExtractor = deps.factExtractor ?? new DefaultSketchFactExtractor();
    this.topicMatcher = deps.topicMatcher ?? new DefaultTopicMatcher();
    this.planner = deps.planner ?? new DefaultLearningPlanner();
  }

  async resolveStrategy(input: { code?: string; courseContent?: TutorPlanningContentContext }): Promise<StrategyResolution> {
    try {
      const snapshot = input.courseContent ?? null;
      const phase = this.resolveActivePhase(snapshot, input.code);
      return this.resolveSnapshotStrategy(snapshot, undefined, phase);
    } catch (error) {
      this.logger.warn(`Strategy resolution failed; using the built-in strategy: ${describeError(error)}`);
      return resolveEffectiveTutorStrategy({});
    }
  }

  async planInitial(input: { code: string; history: readonly TutorDialogTurn[]; difficulty: TutorDifficulty; exampleId?: string; courseContent?: TutorPlanningContentContext }): Promise<TutorPlanningResult | null> {
    const context = await this.match(input.code, input.history, input.difficulty, input.courseContent, input.exampleId);
    if (!context) return this.aspects(input, (flow) => aspectStartPlan(flow));
    if (context.blocked) return context.blocked;
    return this.startPlan(context, sessionHistory(context.topic, input.history, context.state), input.difficulty, context.phase);
  }

  async planAnswered(input: Omit<TutorFollowupInput, "rating">): Promise<TutorPlanningResult | null> {
    const snapshot = input.courseContent;
    // Read-only: match against a copy so that resolving the context cannot change the session
    // state; a question that cannot be resolved yields no context instead of a new plan.
    const readOnly = snapshot?.progressionState
      ? { ...snapshot, progressionState: cloneTutorProgressionState(snapshot.progressionState) }
      : snapshot;
    const context = await this.match(input.code, input.history, input.difficulty, readOnly, input.exampleId, input.supportCycle ? input.currentQuestion : undefined);
    if (!context) return this.aspects({ ...input, courseContent: readOnly }, (flow) => aspectAnsweredPlan(flow, input.currentQuestion));
    if (context.blocked) return context.blocked;
    return answeredQuestionPlan(context, input.currentQuestion, input.history);
  }

  async previewFollowups(input: Omit<TutorFollowupInput, "rating">): Promise<readonly TutorFollowUpPreview[]> {
    const snapshot = input.courseContent;
    if (!snapshot?.progressionState || !this.aspectDefinitions(snapshot, input.exampleId)) return [];
    const previews: TutorFollowUpPreview[] = [];
    for (const rating of [5, 4, 3] as const satisfies readonly TutorAnswerRating[]) {
      const copy = { ...snapshot, progressionState: cloneTutorProgressionState(snapshot.progressionState) };
      const plan = await this.planFollowup({ ...input, rating, courseContent: copy });
      const assignment = plan && !("kind" in plan) ? plan.assignment : undefined;
      if (!assignment) continue;
      const same = previews.find((preview) => JSON.stringify(preview.assignment) === JSON.stringify(assignment));
      if (same) previews[previews.indexOf(same)] = { ratings: [...same.ratings, rating], assignment };
      else previews.push({ ratings: [rating], assignment });
    }
    return previews;
  }

  async planFollowup(input: TutorFollowupInput): Promise<TutorPlanningResult | null> {
    const context = await this.match(input.code, input.history, input.difficulty, input.courseContent, input.exampleId, input.supportCycle ? input.currentQuestion : undefined);
    if (!context) return this.aspects(input, (flow) => aspectFollowupPlan(flow, input.currentQuestion, input.rating, input.supportCycle === true));
    if (context.blocked) return context.blocked;
    // The session view of the answered turn's past, taken before the answer is recorded: the
    // planner adds the current answer itself and must not count it twice.
    const answeredHistory = sessionHistory(context.topic, input.history, context.state);
    recordFollowupObservation(context, input);
    const retry = focusRetryPlan(context, input);
    if (retry) return retry;
    const stateUpdate = updateStateAfterFollowup(context, input);
    const refreshed = await this.match(input.code, input.history, input.difficulty, input.courseContent, input.exampleId);
    // The teacher's focus is finished: the aspect flow takes over with its first question.
    if (!refreshed) return this.aspects(input, (flow) => aspectStartPlan(flow));
    if (refreshed.blocked) return refreshed.blocked;
    return this.continueFollowup(context, refreshed, input, stateUpdate, answeredHistory)
      ?? this.aspects(input, (flow) => aspectStartPlan(flow));
  }

  async planRetry(input: TutorFollowupInput & { readonly assisted: boolean }): Promise<TutorPlanningResult | null> {
    const context = await this.match(input.code, input.history, input.difficulty, input.courseContent, input.exampleId, input.currentQuestion);
    if (!context) return this.aspects(input, (flow) => aspectRetryPlan(flow, input.currentQuestion, input.rating, input.assisted));
    if (context.blocked) return context.blocked;
    // An answer after the reference answer was shown repeats it; it is no evidence (R-SUP-5).
    if (!input.assisted) recordFollowupObservation(context, input);
    return answeredQuestionPlan(context, input.currentQuestion, input.history);
  }

  async leaveQuestion(input: Omit<TutorFollowupInput, "rating">): Promise<void> {
    const context = await this.match(input.code, input.history, input.difficulty, input.courseContent, input.exampleId, input.currentQuestion);
    if (!context) {
      this.aspects(input, (flow) => {
        aspectLeaveQuestion(flow, input.currentQuestion);
        return null;
      });
    }
    if (!context || context.blocked) return;
    const question = findCurriculumQuestion(context.topic, input.currentQuestion, input.history);
    if (question) markQuestionLeft(context.state, context.topic.id, question.id);
  }

  questionGraphic(input: { readonly code: string; readonly currentQuestion: string; readonly exampleId?: string; readonly courseContent?: TutorPlanningContentContext }): { readonly kind: "activity" | "activity-error"; readonly siteCode: string } | undefined {
    return this.aspects(input, (flow) => aspectQuestionGraphic(flow, input.currentQuestion)) ?? undefined;
  }

  /**
   * The aspects of the sketch to choose from with any delivered turn, also one the focus or the free Tutor
   * planned; empty when the sketch has none. Undefined while the aspect flow is not in charge. It reads a copy
   * of the session, so the committed turn stays as it is.
   */
  aspectChoices(input: { readonly code: string; readonly exampleId?: string; readonly courseContent?: TutorPlanningContentContext }): Pick<TutorPlan, "aspectChoices" | "aspectFocus"> | undefined {
    const snapshot = input.courseContent;
    if (!snapshot || !this.aspectDefinitions(snapshot, input.exampleId)) return undefined;
    const copy = snapshot.progressionState ? { ...snapshot, progressionState: cloneTutorProgressionState(snapshot.progressionState) } : snapshot;
    const offered = this.aspects({ ...input, courseContent: copy }, aspectOffer);
    return offered?.aspectChoices ? offered : { aspectChoices: [] };
  }

  /**
   * The aspect files that plan for this request (Tutor concept, stage 2), unless the learner switched planning
   * by aspects off; undefined while the Topic catalog or a free Tutor is in charge.
   */
  private aspectDefinitions(snapshot: TutorPlanningContentContext | undefined, requestedExampleId?: string): readonly AspectDefinition[] | undefined {
    if (snapshot?.aspectPlanning === false || snapshot?.tutor?.status !== "valid" || !snapshot.tutor.aspects?.length) return undefined;
    const annotation = (snapshot.exampleId ?? requestedExampleId) === undefined ? undefined : snapshot.exampleTutorAnnotation;
    // A teacher who set `afterFocus: free` wants the free Tutor after the focus, not the aspect flow.
    if (annotation?.focus !== undefined && annotation.afterFocus === "free") return undefined;
    return snapshot.tutor.aspects;
  }

  /** Runs one step of the aspect flow on the session state; null when the flow is not in charge of this sketch. */
  private aspects<T>(
    input: { readonly code: string; readonly exampleId?: string; readonly courseContent?: TutorPlanningContentContext; readonly difficulty?: TutorDifficulty },
    step: (flow: AspectFlowInput) => T | null,
  ): T | null {
    const snapshot = input.courseContent;
    const definitions = this.aspectDefinitions(snapshot, input.exampleId);
    if (!snapshot || !definitions) return null;
    try {
      if (!aspectFlowApplies(input.code, definitions)) return null;
      const state = snapshot.progressionState ?? createTutorProgressionState(snapshot.revision);
      if (state.revision !== snapshot.revision) resetTutorProgressionState(state, snapshot.revision);
      const annotation = (snapshot.exampleId ?? input.exampleId) === undefined ? undefined : snapshot.exampleTutorAnnotation;
      return step({ code: input.code, state, definitions, revision: snapshot.revision, strategy: this.resolveSnapshotStrategy(snapshot, undefined, "LEARN"), ...(annotation?.aspects ? { preferredAspects: annotation.aspects } : {}), ...(snapshot.diagrams ? { diagrams: true } : {}), ...(input.difficulty === undefined ? {} : { difficulty: input.difficulty }) });
    } catch (error) {
      this.logger.warn(`Aspect planning failed; continuing without a plan: ${describeError(error)}`);
      return null;
    }
  }

  private continueFollowup(
    context: AdapterContext,
    refreshed: AdapterContext,
    input: TutorFollowupInput,
    stateUpdate: FollowupStateUpdate,
    answeredHistory: readonly TutorDialogTurn[],
  ): TutorPlanningResult | null {
    const activeChanged = refreshed.topic.id !== context.topic.id;
    if (!activeChanged && stateUpdate.status === "unresolved") return blockedResult(refreshed, context.state);
    const nextPhase = refreshed.phase;
    if (activeChanged) return this.startPlan(refreshed, sessionHistory(refreshed.topic, input.history, context.state), input.difficulty, nextPhase);
    const planningHistory = [...answeredHistory, answeredTurn(input.currentQuestion)];
    // The answer is evaluated by the strategy that produced the current turn.
    // A phase transition is committed to session state now, but its first plan
    // and strategy are exposed at the next request boundary.
    if (nextPhase !== context.phase) return this.currentTurnPlan(context, planningHistory, input.difficulty);
    if (nextPhase === "DEEPEN" && hasMetDeepeningCriteria(refreshed.topic, context.state.postMasteryEvidence[refreshed.topic.id] ?? [])) {
      context.state.phase = "EXPAND";
      context.state.retainedPhases[refreshed.topic.id] = "EXPAND";
      return this.currentTurnPlan(context, planningHistory, input.difficulty);
    }
    return this.advancePlan(refreshed, input, answeredHistory);
  }

  private startPlan(context: AdapterContext, history: readonly TutorDialogTurn[], difficulty: TutorDifficulty, phase: DidacticPhase): TutorPlanningResult | null {
    if (phase === "EXPAND" && context.expansionBrief) {
      markExpansionTargetUsed(context.state, context.expansionBrief.sourceTopicId, context.expansionBrief.targetTopicId);
      return buildExpansionPlan(context, phase, context.expansionBrief);
    }
    const plan = this.planner.start(context.topic, context.revision, context.facts, history, difficulty, context.strategy.strategy, progressionOptions(context.topic, phase, context.state));
    if (plan) return normalizePlan(plan, context.strategy, context.state, phase, context.extensionTargetTopicId, context.expansionBrief);
    return phase === "LEARN" ? null : exhaustionResult(context, phase);
  }

  private currentTurnPlan(context: AdapterContext, history: readonly TutorDialogTurn[], difficulty: TutorDifficulty): TutorPlanningResult {
    return this.startPlan(context, history, difficulty, context.phase)
      ?? transitionResult(context);
  }

  private advancePlan(context: AdapterContext, input: TutorFollowupInput, answeredHistory: readonly TutorDialogTurn[]): TutorPlanningResult | null {
    const answeredPhase = context.state.phase ?? context.phase;
    if (answeredPhase === "EXPAND") {
      // Every EXPAND step is planned as at phase start: an unused extension first, then an unused
      // post-mastery Topic question, and content-exhausted only when neither exists (R-EXP-2). This
      // holds whatever was answered: the planner cannot advance from a generated extension or from
      // a question it cannot resolve, and advancing from a Topic question would never offer an
      // extension.
      return this.startPlan(context, [...answeredHistory, answeredTurn(input.currentQuestion)], input.difficulty, answeredPhase);
    }
    const plan = this.planner.advance(context.topic, context.revision, context.facts, answeredHistory, input.currentQuestion, input.rating, {
      difficulty: input.difficulty,
      strategy: context.strategy.strategy,
      ...progressionOptions(context.topic, context.state.phase ?? context.phase, context.state),
    });
    const phase = context.state.phase ?? context.phase;
    if (plan) return normalizePlan(plan, context.strategy, context.state, phase, context.extensionTargetTopicId, context.expansionBrief);
    // A weak answer to the last question of a teacher's focus area must not drop the remaining areas.
    const nextArea = phase === "LEARN" && context.topic.id.startsWith(INLINE_FOCUS_TOPIC_PREFIX)
      ? this.planner.start(context.topic, context.revision, context.facts, [...answeredHistory, answeredTurn(input.currentQuestion)], input.difficulty, context.strategy.strategy, { phase })
      : null;
    if (nextArea) return normalizePlan(nextArea, context.strategy, context.state, phase, context.extensionTargetTopicId, context.expansionBrief);
    return phase === "LEARN" ? null : exhaustionResult(context, phase);
  }

  /**
   * Where the learner stands in the teacher's focus of the session's Example. The questions asked and the
   * areas understood are separate: `open` means that questions ran out before the area was understood.
   */
  focusProgress(input: { readonly code: string; readonly courseContent?: TutorPlanningContentContext; readonly focusAsked: boolean }): TutorFocusSummary | undefined {
    const { courseContent, code, focusAsked } = input;
    const focus = courseContent?.exampleId === undefined || courseContent.tutor?.status !== "valid"
      ? undefined
      : courseContent.exampleTutorAnnotation?.focus;
    if (!focus || courseContent?.exampleId === undefined) return undefined;
    const topic = buildInlineFocusTopic(courseContent.exampleId, focus, code);
    const total = focus.length;
    if (!topic) return { progress: { state: "paused", understoodAreas: 0, totalAreas: total, openAreas: [] }, openObjectives: [] };
    const observations = courseContent.progressionState?.masteryEvidence[topic.id] ?? [];
    const open = topic.concepts.filter((concept) => !isMastered(concept, observations));
    const understoodAreas = topic.concepts.length - open.length;
    let state: TutorFocusProgress["state"] = "active";
    if (!focusAsked) state = open.length === 0 ? "completed" : "open";
    return {
      progress: { state, understoodAreas, totalAreas: topic.concepts.length, openAreas: open.map(({ title }) => title) },
      openObjectives: state === "open" ? open.map(({ objective }) => objective) : [],
    };
  }

  /**
   * `boundQuestion` is the question the learner just answered or acts on: while it belongs to a Topic (the
   * teacher's focus or a repository Topic), that Topic stays selected for it, so its outcome is recorded even
   * when the Topic has no other question left (LearningQuestions R-SUP-3, review N2).
   */
  private async match(code: string, history: readonly TutorDialogTurn[], difficulty: TutorDifficulty, supplied?: TutorPlanningContentContext, exampleId?: string, boundQuestion?: string) {
    if (!supplied) return null;
    try {
      return this.matchCourseContent(code, history, difficulty, supplied, exampleId, boundQuestion);
    } catch (error) {
      // The free Tutor stays available, but a failing planner must be visible.
      this.logger.warn(`Course Content planning failed; continuing without a plan: ${describeError(error)}`);
      return null;
    }
  }

  /** Resolves the Topic and phase for this request, then records the selection in the session state. */
  private matchCourseContent(code: string, history: readonly TutorDialogTurn[], difficulty: TutorDifficulty, snapshot: TutorPlanningContentContext, requestedExampleId?: string, boundQuestion?: string): AdapterContext | null {
    const resolution = this.resolveMatch(code, history, difficulty, snapshot, requestedExampleId, boundQuestion);
    return resolution ? applyMatch(resolution) : null;
  }

  /**
   * Pure part of the match: reads the session state (as if reset when it belongs to another
   * revision) and changes nothing.
   */
  private resolveMatch(code: string, history: readonly TutorDialogTurn[], difficulty: TutorDifficulty, snapshot: TutorPlanningContentContext, requestedExampleId?: string, boundQuestion?: string): MatchResolution | null {
    const exampleContextId = snapshot.exampleId ?? requestedExampleId;
    const annotation = exampleContextId === undefined ? undefined : snapshot.exampleTutorAnnotation;
    if (snapshot.tutor?.status !== "valid" || (snapshot.tutor.topics.length === 0 && annotation?.focus === undefined)) return null;
    const topics = snapshot.tutor.topics;
    const facts = this.factExtractor.extract(code);
    const { inline, focusThenFree, matches } = this.candidateMatches({ topics, facts, code, annotation, exampleContextId, aspectFlow: this.aspectDefinitions(snapshot, requestedExampleId) !== undefined });
    const { state, view, resetsRevision } = progressionView(snapshot);
    const learnStrategy = this.resolveSnapshotStrategy(snapshot, annotation, "LEARN");
    const classifications = classifyMatches(matches, facts, history, view, difficulty, learnStrategy.strategy);
    const { selected, retryPending } = selectMatch(classifications, { view, history, inline, focusThenFree, boundQuestion });
    if (!selected) return { state, revision: snapshot.revision, resetsRevision, selection: null };
    const topic = selected.match.topic;
    const phase = phaseForTopic(view, topic.id, selected.classification.status);
    const extensionTargetTopicId = resolveExtensionTarget(topics, view.activeTopicId, view.phase ?? "LEARN", topic.id);
    const expansionBrief = resolveExpansionBrief(topics, topic, phase, view);
    return {
      state,
      revision: snapshot.revision,
      resetsRevision,
      selection: {
        facts,
        topic,
        phase,
        unresolved: selected.classification.status === "unresolved" && !retryPending,
        strategy: this.resolveSnapshotStrategy(snapshot, annotation, phase),
        ...(extensionTargetTopicId ? { extensionTargetTopicId } : {}),
        ...(expansionBrief ? { expansionBrief } : {}),
      },
    };
  }

  /** The Topics that may plan for this request, in order: the teacher's focus first, then the repository's. */
  private candidateMatches(input: {
    readonly topics: readonly CurriculumTopic[];
    readonly facts: ReturnType<SketchFactExtractor["extract"]>;
    readonly code: string;
    readonly annotation: ExampleTutorAnnotation | undefined;
    readonly exampleContextId: string | undefined;
    readonly aspectFlow: boolean;
  }): { readonly inline: TopicMatch | undefined; readonly focusThenFree: boolean; readonly matches: readonly TopicMatch[] } {
    const { annotation, exampleContextId, aspectFlow } = input;
    const inline = inlineFocusMatch(exampleContextId, annotation, input.code);
    // The teacher's focus runs first; by default the Tutor then continues freely, without repository Topics.
    const focusThenFree = exampleContextId !== undefined && annotation?.focus !== undefined && (aspectFlow || (annotation.afterFocus ?? "free") === "free");
    // With the aspect flow the Topic catalog does not plan: only the teacher's focus is matched here.
    const repositoryMatches = focusThenFree || aspectFlow ? [] : this.topicMatcher.match(input.topics, input.facts);
    return { inline, focusThenFree, matches: [...(inline ? [inline] : []), ...orderTopicMatches(repositoryMatches, annotation)] };
  }

  private resolveSnapshotStrategy(
    snapshot: TutorPlanningContentContext | null,
    knownAnnotation?: ExampleTutorAnnotation,
    phase: DidacticPhase = "LEARN",
  ): StrategyResolution {
    if (snapshot?.tutor?.status !== "valid") return resolveEffectiveTutorStrategy({});
    const tutor = snapshot.tutor;
    const annotation = knownAnnotation ?? snapshot.exampleTutorAnnotation;
    const repositoryDefault = tutor.manifest.defaultStrategy === undefined
      ? undefined
      : tutor.strategies.find(({ id }) => id === tutor.manifest.defaultStrategy);
    const perExample = annotation?.strategy === undefined
      ? undefined
      : tutor.strategies.find(({ id }) => id === annotation.strategy);
    const phaseStrategyId = phase === "LEARN" || tutor.manifest.schemaVersion !== 2
      ? undefined
      : tutor.manifest.phaseStrategies?.[phase.toLowerCase() as "deepen" | "expand"];
    const phaseStrategy = phaseStrategyId === undefined
      ? undefined
      : tutor.strategies.find(({ id }) => id === phaseStrategyId);
    return resolveEffectiveTutorStrategy({ perExample, repositoryDefault: phaseStrategy ?? repositoryDefault });
  }

  private resolveActivePhase(snapshot: TutorPlanningContentContext | null, code?: string): DidacticPhase {
    const state = snapshot?.progressionState;
    if (!snapshot || !code || !state?.activeTopicId || !state.phase || state.phase === "LEARN") return "LEARN";
    if (state.revision !== snapshot.revision || snapshot.tutor?.status !== "valid") return "LEARN";
    const facts = this.factExtractor.extract(code);
    const annotation = snapshot.exampleId === undefined ? undefined : snapshot.exampleTutorAnnotation;
    const inline = inlineFocusMatch(snapshot.exampleId, annotation, code);
    return [...(inline ? [inline] : []), ...this.topicMatcher.match(snapshot.tutor.topics, facts)].some(({ topic }) => topic.id === state.activeTopicId)
      ? state.phase
      : "LEARN";
  }
}

type MatchResolution = {
  readonly state: TutorProgressionState;
  readonly revision: string;
  readonly resetsRevision: boolean;
  readonly selection: {
    readonly facts: ReturnType<SketchFactExtractor["extract"]>;
    readonly topic: CurriculumTopic;
    readonly phase: DidacticPhase;
    readonly unresolved: boolean;
    readonly strategy: StrategyResolution;
    readonly extensionTargetTopicId?: string;
    readonly expansionBrief?: TutorExpansionBrief;
  } | null;
};

/** The state-changing part of the match: the only place a match writes the session state. */
function applyMatch({ state, revision, resetsRevision, selection }: MatchResolution): AdapterContext | null {
  if (resetsRevision) resetTutorProgressionState(state, revision);
  if (!selection) return null;
  state.activeTopicId = selection.topic.id;
  state.phase = selection.phase;
  state.progressionBlockedReason = undefined;
  const context: AdapterContext = {
    revision,
    facts: selection.facts,
    topic: selection.topic,
    strategy: selection.strategy,
    phase: selection.phase,
    state,
    ...(selection.extensionTargetTopicId ? { extensionTargetTopicId: selection.extensionTargetTopicId } : {}),
    ...(selection.expansionBrief ? { expansionBrief: selection.expansionBrief } : {}),
  };
  return selection.unresolved ? { ...context, blocked: blockedResult(context, state) } : context;
}

function describeError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

type ClassifiedTopicMatch = {
  readonly match: TopicMatch;
  readonly classification: TopicClassification;
};

function classifyMatches(
  matches: readonly TopicMatch[],
  facts: ReturnType<SketchFactExtractor["extract"]>,
  history: readonly TutorDialogTurn[],
  state: TutorProgressionState,
  difficulty: TutorDifficulty,
  strategy: EffectiveTutorStrategy,
): readonly ClassifiedTopicMatch[] {
  return matches.map((match) => ({
    match,
    classification: classifyWithState(match.topic, facts, history, state, difficulty, strategy),
  }));
}

function selectProgressionMatch(
  classifications: readonly ClassifiedTopicMatch[],
  state: TutorProgressionState,
): ClassifiedTopicMatch | undefined {
  return classifications.find(({ classification }) => classification.status === "probeable")
    ?? classifications.find(({ classification }) => classification.status === "unresolved")
    ?? (state.activeTopicId ? classifications.find(({ match }) => match.topic.id === state.activeTopicId) : undefined)
    ?? classifications.find(({ classification }) => classification.status === "mastered");
}

/** The session state to read: as if it had been reset when it belongs to another revision. */
function progressionView(snapshot: TutorPlanningContentContext): { readonly state: TutorProgressionState; readonly view: TutorProgressionState; readonly resetsRevision: boolean } {
  const state = snapshot.progressionState ?? createTutorProgressionState(snapshot.revision);
  const resetsRevision = state.revision !== snapshot.revision;
  return { state, view: resetsRevision ? createTutorProgressionState(snapshot.revision) : state, resetsRevision };
}

function selectMatch(
  classifications: readonly ClassifiedTopicMatch[],
  input: {
    readonly view: TutorProgressionState;
    readonly history: readonly TutorDialogTurn[];
    readonly inline: TopicMatch | undefined;
    readonly focusThenFree: boolean;
    readonly boundQuestion: string | undefined;
  },
): { readonly selected: ClassifiedTopicMatch | undefined; readonly retryPending: boolean } {
  const { view, history, inline, focusThenFree, boundQuestion } = input;
  // The question the learner acts on keeps its Topic selected, focus or not, even when that Topic has no
  // other question left: its answer must still be recorded (LearningQuestions R-SUP-3, review N2).
  const bound = boundQuestion === undefined ? undefined : classifications.find(({ match }) => boundToTopic(match.topic, view, boundQuestion, history));
  // A finished focus (mastered, or out of questions) hands over to the free Tutor.
  const retryPending = bound !== undefined || (inline !== undefined && focusRetryPending(inline.topic, view));
  const open = focusThenFree && !retryPending ? classifications.filter(({ classification }) => classification.status === "probeable") : classifications;
  return { selected: bound ?? selectProgressionMatch(open, view), retryPending };
}

function resolveExtensionTarget(
  topics: readonly CurriculumTopic[],
  previousTopicId: string | undefined,
  previousPhase: DidacticPhase,
  nextTopicId: string,
): string | undefined {
  if (!previousTopicId || previousPhase !== "EXPAND" || previousTopicId === nextTopicId) return undefined;
  const previousTopic = topics.find(({ id }) => id === previousTopicId);
  return previousTopic !== undefined && previousTopic.schemaVersion !== 1 && previousTopic.extensions?.some(({ topic }) => topic === nextTopicId)
    ? nextTopicId
    : undefined;
}

function resolveExpansionBrief(
  topics: readonly CurriculumTopic[],
  topic: CurriculumTopic,
  phase: DidacticPhase,
  state: TutorProgressionState,
): TutorExpansionBrief | undefined {
  if (phase !== "EXPAND" || topic.schemaVersion === 1 || !topic.extensions) return undefined;
  const usedTargets = new Set(state.usedExpansionTargetTopicIds[topic.id] ?? []);
  const extension = topic.extensions.find(({ topic: targetTopicId }) =>
    topics.some(({ id }) => id === targetTopicId) && !usedTargets.has(targetTopicId),
  );
  return extension
    ? { sourceTopicId: topic.id, targetTopicId: extension.topic, objective: extension.objective }
    : undefined;
}

function recordFollowupObservation(context: AdapterContext, input: TutorFollowupInput): void {
  const expansionTargetId = answeredExpansionTarget(context.topic, context.state, input.currentQuestion);
  if (expansionTargetId) {
    const id = expansionQuestionId(expansionTargetId);
    appendEvidence(context.state, "postMasteryEvidence", context.topic.id, {
      questionId: id,
      conceptId: id,
      indicatorId: EXPANSION_INDICATOR_ID,
      kind: "transfer",
      rating: input.rating,
    });
    return;
  }
  const current = findCurriculumQuestion(context.topic, input.currentQuestion, input.history);
  if (!current) return;
  const evidenceKey = context.phase === "DEEPEN" || context.phase === "EXPAND"
    ? "postMasteryEvidence"
    : "masteryEvidence";
  appendEvidence(context.state, evidenceKey, context.topic.id, toObservation(current, input.rating));
}

type FollowupStateUpdate = {
  readonly status: TopicClassification["status"];
};

function updateStateAfterFollowup(context: AdapterContext, input: TutorFollowupInput): FollowupStateUpdate {
  if (context.phase !== "LEARN") return { status: "mastered" };
  const classification = classifyWithState(
    context.topic,
    context.facts,
    input.history,
    context.state,
    input.difficulty,
    context.strategy.strategy,
  );
  if (classification.status !== "mastered") return { status: classification.status };
  markTopicMastered(context.state, context.topic.id);
  context.state.phase = "DEEPEN";
  context.state.retainedPhases[context.topic.id] = "DEEPEN";
  return { status: classification.status };
}

function normalizePlan(plan: Awaited<ReturnType<LearningPlanner["start"]>>, strategy = resolveEffectiveTutorStrategy({}), state?: TutorProgressionState, phase: DidacticPhase = "LEARN", extensionTargetTopicId?: string, expansionBrief?: TutorExpansionBrief): TutorPlan {
  if (!plan) throw new Error("Cannot normalize an empty tutor plan");
  return {
    ...plan.brief,
    ...(plan.brief.scaffold ? { scaffold: { ...plan.brief.scaffold } } : {}),
    contentRevision: plan.contentRevision,
    strategyId: strategy.strategy.id,
    strategySource: strategy.source === "built-in" ? "built-in" : "repository",
    effectiveStrategy: strategy.strategy,
    learningPhase: phase,
    ...(state?.activeTopicId ? { activeTopicId: state.activeTopicId } : {}),
    ...(state ? { masteredTopicIds: [...state.masteredTopicIds] } : {}),
    ...(state?.progressionBlockedReason ? { progressionBlockedReason: state.progressionBlockedReason } : {}),
    ...(extensionTargetTopicId ? { extensionTargetTopicId } : {}),
    ...(expansionBrief ? { expansionBrief } : {}),
  };
}

type AdapterContext = {
  readonly revision: string;
  readonly facts: ReturnType<SketchFactExtractor["extract"]>;
  readonly topic: CurriculumTopic;
  readonly strategy: StrategyResolution;
  readonly phase: DidacticPhase;
  readonly state: TutorProgressionState;
  readonly extensionTargetTopicId?: string;
  readonly expansionBrief?: TutorExpansionBrief;
  readonly blocked?: TutorPlanningBlocked;
};

/** The teacher-authored focus of an Example always comes first and needs no sketch-fact activation. */
function inlineFocusMatch(exampleId: string | undefined, annotation: ExampleTutorAnnotation | undefined, code: string): TopicMatch | undefined {
  if (exampleId === undefined || annotation?.focus === undefined) return undefined;
  const topic = buildInlineFocusTopic(exampleId, annotation.focus, code);
  return topic ? { topic, score: Number.MAX_SAFE_INTEGER } : undefined;
}

/** The latest focus answer was weak and a first attempt: the learner still answers that question once more. */
function focusRetryPending(topic: CurriculumTopic, state: TutorProgressionState): boolean {
  const evidence = state.masteryEvidence[topic.id] ?? [];
  const last = evidence.at(-1);
  return last !== undefined && last.rating <= 2 && evidence.filter(({ questionId }) => questionId === last.questionId).length === 1;
}

/** The bound question is a question of this Topic that was not left; its answer still belongs to the Topic. */
function boundToTopic(topic: CurriculumTopic, state: TutorProgressionState, boundQuestion: string, history: readonly TutorDialogTurn[]): boolean {
  const question = findCurriculumQuestion(topic, boundQuestion, history);
  return question !== null && !(state.leftQuestionIds?.[topic.id] ?? []).includes(question.id);
}

/**
 * After a weak answer the Tutor gives a hint and asks the same focus question once more, so that a learner
 * can still show the understanding; a second weak answer moves on and leaves the area open.
 */
function focusRetryPlan(context: AdapterContext, input: TutorFollowupInput): TutorPlan | null {
  if (context.phase !== "LEARN" || input.rating > 2 || !context.topic.id.startsWith(INLINE_FOCUS_TOPIC_PREFIX)) return null;
  const question = findCurriculumQuestion(context.topic, input.currentQuestion, input.history);
  const concept = question ? context.topic.concepts.find(({ id }) => id === question.concept) : undefined;
  if (!question || !concept) return null;
  // The dialog counts too: a request without a stored session has no evidence of the earlier attempt.
  const recorded = (context.state.masteryEvidence[context.topic.id] ?? []).filter(({ questionId }) => questionId === question.id).length;
  const inDialog = input.history.filter((turn) => resolveTurnQuestion(context.topic, turn)?.id === question.id).length;
  if (Math.max(recorded, inDialog + 1) !== 1) return null;
  return normalizePlan(buildPlan(context.topic, context.revision, concept, question), context.strategy, context.state, "LEARN");
}

function orderTopicMatches(matches: readonly TopicMatch[], annotation?: ExampleTutorAnnotation): readonly TopicMatch[] {
  const byId = new Map(matches.map((match) => [match.topic.id, match]));
  const boundIds = [
    ...(annotation?.primaryTopic ? [annotation.primaryTopic] : []),
    ...(annotation?.topics ?? []),
  ];
  const bound = boundIds.map((id) => byId.get(id)).filter((match): match is TopicMatch => match !== undefined);
  const boundSet = new Set(bound.map(({ topic }) => topic.id));
  return [...bound, ...matches.filter(({ topic }) => !boundSet.has(topic.id))];
}

function phaseForTopic(state: TutorProgressionState, topicId: string, classification?: string): DidacticPhase {
  if (classification === "mastered" || state.masteredTopicIds.includes(topicId)) return state.retainedPhases[topicId] ?? "DEEPEN";
  return "LEARN";
}

function progressionOptions(topic: CurriculumTopic, phase: DidacticPhase, state: TutorProgressionState) {
  if (phase === "LEARN") return { phase } as const;
  const criteria = deepeningCriteria(topic);
  const existingQuestionKinds = (state.postMasteryEvidence[topic.id] ?? []).map(({ kind }) => kind);
  return {
    phase,
    preferredQuestionKinds: criteria.requiredQuestionKinds,
    existingQuestionKinds,
  } as const;
}

/**
 * The Topic's turns of the whole Tutor session, as the planner and the Topic classification see
 * them. The browser sends only the last INPUT_LIMITS.tutor.maxHistoryEntries dialog turns, while
 * the progression state keeps every answered planned question of the session as evidence. A
 * question that has left the dialog window is therefore restored from the evidence: it stays used
 * (strict repetition never reuses a Question ID, TutorQuality SSOT §3), and its LEARN rating keeps
 * counting for Concept mastery. Stored evidence wins over a dialog turn for the same question;
 * post-mastery evidence marks questions as used without counting toward LEARN mastery.
 */
function sessionHistory(
  topic: CurriculumTopic,
  history: readonly TutorDialogTurn[],
  state: TutorProgressionState,
): TutorDialogTurn[] {
  const textById = new Map(topic.questions.map((question) => [question.id, question.text ?? question.template ?? question.id]));
  const mastery = state.masteryEvidence[topic.id] ?? [];
  const evidenceTurns = [
    ...mastery.map((observation) => ({ observation, rated: true })),
    ...(state.postMasteryEvidence[topic.id] ?? []).map((observation) => ({ observation, rated: false })),
  ].map(({ observation, rated }): TutorDialogTurn => ({
    question: textById.get(observation.questionId) ?? observation.questionId,
    questionId: observation.questionId,
    answer: "",
    responseStyle: "normal",
    ...(rated ? { answerRating: observation.rating } : {}),
  }));
  // A skipped question, or one closed after the reference answer, stays used but without a rating (R-SUP-5).
  const leftTurns = (state.leftQuestionIds?.[topic.id] ?? []).map((questionId): TutorDialogTurn => ({
    question: textById.get(questionId) ?? questionId,
    questionId,
    answer: "",
    responseStyle: "normal",
  }));
  // The dialog turns come from the browser. Their ratings never count as mastery evidence (ADR 0007):
  // only the evidence the server recorded does. A turn stays a used question, without a rating.
  const dialogTurns = history.map((turn) => {
    const { answerRating: _clientRating, ...unrated } = turn;
    const questionId = resolveTurnQuestion(topic, turn)?.id;
    return questionId === undefined ? unrated : { ...unrated, questionId };
  });
  return [...evidenceTurns, ...leftTurns, ...dialogTurns];
}

/** The question being answered, as a used turn without a rating of its own. */
function answeredTurn(currentQuestion: string): TutorDialogTurn {
  return { question: currentQuestion, answer: "", responseStyle: "normal" };
}

function classifyWithState(
  topic: CurriculumTopic,
  facts: ReturnType<SketchFactExtractor["extract"]>,
  history: readonly TutorDialogTurn[],
  state: TutorProgressionState,
  difficulty: TutorDifficulty,
  strategy: EffectiveTutorStrategy,
) {
  const session = sessionHistory(topic, history, state);
  const usedQuestionIds = collectUsedQuestionIds(topic, session);
  const classification = classifyTopic(topic, facts, collectObservations(topic, session), usedQuestionIds, difficulty, strategy);
  if (state.masteredTopicIds.includes(topic.id) && classification.status !== "inapplicable") {
    return { status: "mastered", masteryDomain: classification.masteryDomain } satisfies TopicClassification;
  }
  return classification;
}

const EXPANSION_INDICATOR_ID = "expansion";

function expansionQuestionId(targetTopicId: string): string {
  return `expand-${targetTopicId.slice(0, 56)}`;
}

function expansionQuestionText(objective: string): string {
  return tutorServerText().expansionQuestion(objective);
}

/** Whether the text is the extension question for this objective, in any Tutor language. */
function isExpansionQuestion(objective: string, question: string): boolean {
  return inEveryTutorLanguage((texts) => texts.expansionQuestion(objective)).includes(question);
}

// The dialog request carries only the text of the answered question, not its ID.
// A generated extension question is therefore recognized by the extension targets
// the application already recorded as delivered for this Topic; the text is built
// by the same function that generated it.
function answeredExpansionTarget(topic: CurriculumTopic, state: TutorProgressionState, currentQuestion: string): string | undefined {
  if (topic.schemaVersion === 1 || !topic.extensions) return undefined;
  const delivered = new Set(state.usedExpansionTargetTopicIds[topic.id] ?? []);
  return topic.extensions.find(({ topic: targetTopicId, objective }) =>
    delivered.has(targetTopicId) && isExpansionQuestion(objective, currentQuestion),
  )?.topic;
}

// The plan of the question being answered, resolved by identity: a generated extension the
// application delivered for this Topic, or a Topic question. Reserves nothing in the state.
function answeredQuestionPlan(context: AdapterContext, currentQuestion: string, history: readonly TutorDialogTurn[]): TutorPlan | null {
  const expansionTargetId = answeredExpansionTarget(context.topic, context.state, currentQuestion);
  const extension = expansionTargetId && context.topic.schemaVersion !== 1
    ? context.topic.extensions?.find(({ topic }) => topic === expansionTargetId)
    : undefined;
  if (extension) {
    return buildExpansionPlan(context, context.phase, { sourceTopicId: context.topic.id, targetTopicId: extension.topic, objective: extension.objective });
  }
  const question = findCurriculumQuestion(context.topic, currentQuestion, history);
  const concept = question ? context.topic.concepts.find(({ id }) => id === question.concept) : undefined;
  if (!question || !concept) return null;
  return normalizePlan(buildPlan(context.topic, context.revision, concept, question), context.strategy, context.state, context.phase, context.extensionTargetTopicId);
}

function buildExpansionPlan(context: AdapterContext, phase: DidacticPhase, expansionBrief: TutorExpansionBrief): TutorPlan {
  const questionId = expansionQuestionId(expansionBrief.targetTopicId);
  return {
    topicId: context.topic.id,
    topicTitle: context.topic.title,
    conceptId: questionId,
    conceptTitle: tutorServerText().expansionTitle,
    objective: expansionBrief.objective,
    questionId,
    questionKind: "transfer",
    indicatorId: EXPANSION_INDICATOR_ID,
    indicator: expansionBrief.objective,
    question: expansionQuestionText(expansionBrief.objective),
    misconceptions: [],
    contentRevision: context.revision,
    strategyId: context.strategy.strategy.id,
    strategySource: context.strategy.source === "built-in" ? "built-in" : "repository",
    effectiveStrategy: context.strategy.strategy,
    learningPhase: phase,
    activeTopicId: context.state.activeTopicId,
    masteredTopicIds: [...context.state.masteredTopicIds],
    expansionBrief,
  };
}

type PlanningContext = Pick<AdapterContext, "revision" | "topic" | "strategy" | "phase" | "state">;

function exhaustionResult(context: PlanningContext, phase: DidacticPhase): TutorPlanningBlocked {
  context.state.phase = phase;
  context.state.progressionBlockedReason = "content-exhausted";
  return {
    kind: "blocked",
    progressionBlockedReason: "content-exhausted",
    contentRevision: context.revision,
    learningPhase: phase,
    activeTopicId: context.topic.id,
    masteredTopicIds: [...context.state.masteredTopicIds],
    strategyId: context.strategy.strategy.id,
    strategySource: context.strategy.source === "built-in" ? "built-in" : "repository",
    effectiveStrategy: context.strategy.strategy,
  };
}

function transitionResult(context: PlanningContext): import("./tutor-planning").TutorPlanningTransition {
  return {
    kind: "transition",
    contentRevision: context.revision,
    learningPhase: context.phase,
    activeTopicId: context.topic.id,
    masteredTopicIds: [...context.state.masteredTopicIds],
    strategyId: context.strategy.strategy.id,
    strategySource: context.strategy.source === "built-in" ? "built-in" : "repository",
    effectiveStrategy: context.strategy.strategy,
  };
}

function blockedResult(context: PlanningContext, state: TutorProgressionState): TutorPlanningBlocked {
  state.phase = context.phase;
  state.progressionBlockedReason = "content-exhausted";
  return {
    kind: "blocked",
    progressionBlockedReason: "content-exhausted",
    contentRevision: context.revision,
    learningPhase: context.phase,
    activeTopicId: context.topic.id,
    masteredTopicIds: [...state.masteredTopicIds],
    strategyId: context.strategy.strategy.id,
    strategySource: context.strategy.source === "built-in" ? "built-in" : "repository",
    effectiveStrategy: context.strategy.strategy,
  };
}


function toObservation(current: CurriculumQuestion, rating: Parameters<NonNullable<LearningPlanner["advance"]>>[5]): Observation {
  return {
    questionId: current.id,
    conceptId: current.concept,
    indicatorId: current.indicator,
    kind: current.kind,
    rating,
  };
}
