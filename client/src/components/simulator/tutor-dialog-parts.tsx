import { ArrowLeft } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { TutorTranscriptContent, TutorTranscriptEntry } from "@/types/tutor-transcript";
import {
  TUTOR_REFERENCE_AFTER_ANSWER_ATTEMPTS,
  TUTOR_SKIP_AFTER_CLARIFICATIONS,
  type TutorAnswerRating,
  type TutorFocusProgress,
  type TutorSupportAction,
  type TutorSupportState,
} from "@shared/tutor";
import { type TutorStrings, useTutorStrings } from "@/lib/tutor-strings";
import { TutorText } from "./tutor-text";

const LABEL = "text-ui-xs font-medium text-muted-foreground";
// Long labels wrap inside the available width instead of running out of the help (review R3).
const HELP_ACTION = "multiline-btn h-auto min-h-[var(--ui-button-height)] max-w-full whitespace-normal break-words py-1 text-left border-border";

/**
 * Where an entry is shown (LearningQuestions 10.7): in the history, as the latest step of the current question,
 * or as the note on a skipped question above the next one. A rated answer shows its stars at its feedback in
 * every place.
 */
type TutorEntryPlacement = "history" | "current" | "previous";

function Stars({ rating }: { readonly rating: TutorAnswerRating }) {
  const t = useTutorStrings();
  return (
    <span className="text-rating" aria-label={t.entry.ratingLabel(rating)} data-testid="tutor-answer-rating">
      {"★".repeat(rating)}{"☆".repeat(5 - rating)}
    </span>
  );
}

function LearnerText({ label, text }: { readonly label: string; readonly text: string }) {
  return (
    <div>
      <p className={LABEL}>{label}</p>
      <p className="mt-1 whitespace-pre-wrap leading-relaxed text-foreground">{text}</p>
    </div>
  );
}

function QuestionReference({ question, label }: { readonly question: string; readonly label: string }) {
  return (
    <p className="text-ui-sm text-muted-foreground">
      <span className="font-medium">{label}: </span><TutorText text={question} />
    </p>
  );
}

function TurnEntry({ entry, placement }: { readonly entry: Extract<TutorTranscriptContent, { kind: "turn" }>; readonly placement: TutorEntryPlacement }) {
  const t = useTutorStrings();
  const { turn, assisted } = entry;
  const heading = turn.responseStyle === "philosophical" ? t.entry.reflectiveFeedback : t.entry.feedback;
  // An answer after the reference answer is not rated (R-SUP-5), whatever the response carried.
  const rating = assisted ? undefined : turn.answerRating;
  return (
    <div className="flex flex-col gap-3" data-testid={placement === "history" ? "tutor-history-turn" : "tutor-step-feedback"}>
      {placement === "history" && (
        <div>
          <p className={LABEL}>{t.question.question}</p>
          <p className="mt-1 leading-relaxed text-foreground"><TutorText text={turn.question} /></p>
        </div>
      )}
      {placement === "previous" && <QuestionReference label={t.question.previous} question={turn.question} />}
      <LearnerText label={t.entry.yourAnswer} text={turn.answer} />
      {(turn.feedback || assisted || rating !== undefined) && (
        <div data-testid="tutor-history-feedback">
          <p className={`flex flex-wrap items-center gap-x-2 ${LABEL}`}>
            {heading}
            {rating !== undefined && <Stars rating={rating} />}
            {assisted && <span data-testid="tutor-assisted-answer">{t.entry.assisted}</span>}
          </p>
          {turn.feedback && <p className="mt-1 leading-relaxed text-foreground"><TutorText text={turn.feedback} /></p>}
        </div>
      )}
    </div>
  );
}

function ReferenceEntry({ entry }: { readonly entry: Extract<TutorTranscriptContent, { kind: "reference" }> }) {
  const t = useTutorStrings();
  const { reference } = entry;
  return (
    <div className="border-l-2 border-dashed border-border pl-3" data-testid="tutor-reference">
      <p className={LABEL}>{t.entry.referenceUsed}</p>
      {reference.status === "available" ? (
        <>
          <p className="mt-1 font-medium leading-relaxed text-foreground"><TutorText text={reference.answer} /></p>
          {reference.assumptions && <p className="mt-1 text-ui-xs text-muted-foreground">{t.entry.assumptions}: {reference.assumptions.join(", ")}</p>}
          <p className="mt-1 leading-relaxed text-foreground"><TutorText text={reference.explanation} /></p>
        </>
      ) : (
        <p className="mt-1 leading-relaxed text-foreground" data-testid="tutor-reference-unavailable">
          {reference.reason === "not-applicable"
            ? t.entry.referenceNotApplicable
            : t.entry.referenceMissing}
        </p>
      )}
    </div>
  );
}

/** One entry of the dialog; clarifications, hints, reference answers and skips are never rated. */
export function TutorEntry({ entry, placement }: { readonly entry: TutorTranscriptContent; readonly placement: TutorEntryPlacement }) {
  const t = useTutorStrings();
  switch (entry.kind) {
    case "turn":
      return <TurnEntry entry={entry} placement={placement} />;
    case "skip":
      return (
        <p className="text-ui-sm text-muted-foreground" data-testid="tutor-skip-note">
          {placement === "previous" ? t.entry.skippedPrevious : t.entry.skipped}
          <TutorText text={entry.question} />
        </p>
      );
    case "reference":
      return <ReferenceEntry entry={entry} />;
    case "clarification":
    case "hint":
      return (
        <div className="flex flex-col gap-3" data-testid={entry.kind === "clarification" ? "tutor-clarification" : "tutor-hint"}>
          {placement === "history" && <QuestionReference label={t.question.question} question={entry.question} />}
          {entry.learnerText && <LearnerText label={t.entry.yourQuestion} text={entry.learnerText} />}
          <div>
            <p className={LABEL}>{entry.kind === "clarification" ? t.entry.clarification : t.entry.hint}</p>
            <p className="mt-1 leading-relaxed text-foreground"><TutorText text={entry.text} /></p>
          </div>
        </div>
      );
  }
}

/** Says who is asking and how far the learner got, in the words of the learner, not of the planner. */
function tutorFocusStatusText(focus: TutorFocusProgress | null, t: TutorStrings): string {
  if (!focus) return t.focus.free;
  if (focus.state === "active") return t.focus.active(focus.understoodAreas, focus.totalAreas);
  if (focus.state !== "open") return focus.state === "paused" ? t.focus.paused : t.focus.done;
  return t.focus.exhausted(focus.understoodAreas, focus.totalAreas, focus.openAreas.join(", "));
}

/** Earlier questions, answers with their rating, the learning state and the session rating (LearningQuestions 10.7). */
export function TutorHistoryView({
  transcript,
  focusProgress,
  sessionRating,
  ratedAnswerCount,
  onBack,
}: {
  readonly transcript: readonly TutorTranscriptEntry[];
  readonly focusProgress: TutorFocusProgress | null;
  readonly sessionRating: number | null;
  readonly ratedAnswerCount: number;
  readonly onBack: () => void;
}) {
  const t = useTutorStrings();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-4 text-left pr-[calc(1rem+var(--ui-floating-nav-inset))]" data-testid="tutor-history-view">
      <div>
        <Button type="button" variant="outline" size="sm" onClick={onBack} data-testid="tutor-back-to-question">
          <ArrowLeft aria-hidden="true" />
          {t.historyView.back}
        </Button>
      </div>
      <h2 className="mt-4 font-semibold text-foreground">{t.historyView.title}</h2>
      <p className="mt-2 text-ui-sm text-muted-foreground" data-testid="tutor-focus-status">{tutorFocusStatusText(focusProgress, t)}</p>
      {sessionRating !== null && (
        <p className="mt-1 text-ui-sm text-muted-foreground" data-testid="tutor-session-rating">
          {t.historyView.average(sessionRating.toLocaleString(t.historyView.locale, { maximumFractionDigits: 1 }), ratedAnswerCount)}
        </p>
      )}
      {transcript.length === 0 ? (
        <p className="mt-4 text-ui-sm text-muted-foreground">{t.historyView.empty}</p>
      ) : (
        <ol className="mt-4 flex flex-col">
          {transcript.map((entry) => (
            <li key={entry.id} className="border-t border-border py-4">
              <TutorEntry entry={entry} placement="history" />
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

/** The rule and the current state behind each further help, on request only (LearningQuestions 10.7). */
function revealRule(support: TutorSupportState, t: TutorStrings): string {
  // Whether a reviewed reference fits does not depend on the attempts: no promise of one that does not exist (review R2).
  if (!support.referenceAvailable) return t.help.referenceNone;
  if (!support.canRevealReference) {
    const left = Math.max(0, TUTOR_REFERENCE_AFTER_ANSWER_ATTEMPTS - support.answerAttempts);
    return t.help.referenceAfter(TUTOR_REFERENCE_AFTER_ANSWER_ATTEMPTS, left);
  }
  return t.help.referenceUnlocked;
}

function skipRule(support: TutorSupportState, t: TutorStrings): string {
  if (support.canSkip) return t.help.skipUnlocked;
  const left = Math.max(0, TUTOR_SKIP_AFTER_CLARIFICATIONS - support.clarifications);
  return t.help.skipAfter(TUTOR_SKIP_AFTER_CLARIFICATIONS, left);
}

/**
 * The help offer of the current question (LearningQuestions 3.10, 10.7): only actions the server allows right now,
 * each labelled; the rules stay one click away. Opening it or its rules sends nothing and counts nothing.
 */
export function TutorHelpOffer({ id, support, busy, onAction }: {
  readonly id: string;
  readonly support: TutorSupportState;
  readonly busy: boolean;
  readonly onAction: (action: TutorSupportAction) => void;
}) {
  const t = useTutorStrings();
  const canReveal = support.canRevealReference && support.referenceAvailable;
  return (
    <section id={id} aria-label={t.composer.help} className="flex min-w-0 flex-col gap-3 rounded-md border border-border p-3" data-testid="tutor-support-actions">
      <div className="flex min-w-0 flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className={HELP_ACTION} disabled={busy} onClick={() => onAction("clarify")} data-testid="tutor-action-clarify">
          {t.help.clarify}
        </Button>
        <Button type="button" size="sm" variant="outline" className={HELP_ACTION} disabled={busy} onClick={() => onAction("hint")} data-testid="tutor-action-hint">
          {t.help.hint}
        </Button>
        {support.canSkip && (
          <Button type="button" size="sm" variant="outline" className={HELP_ACTION} disabled={busy} onClick={() => onAction("skip")} data-testid="tutor-action-skip">
            {t.help.skip}
          </Button>
        )}
        {canReveal && (
          <Button type="button" size="sm" variant="outline" className={HELP_ACTION} disabled={busy} onClick={() => onAction("reveal")} data-testid="tutor-action-reveal">
            {t.help.reveal}
          </Button>
        )}
      </div>
      <details className="text-ui-sm text-muted-foreground" data-testid="tutor-support-rules">
        <summary className="cursor-pointer rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
          {t.help.rulesSummary}
        </summary>
        <p className="mt-2">{t.help.rulesIntro}</p>
        <p className="mt-1" data-testid="tutor-skip-reason">{skipRule(support, t)}</p>
        <p className="mt-1" data-testid="tutor-reveal-reason">{revealRule(support, t)}</p>
        <p className="mt-1" data-testid="tutor-support-status">
          {t.help.soFar(support.answerAttempts, support.clarifications, support.referenceShown)}
        </p>
      </details>
    </section>
  );
}
