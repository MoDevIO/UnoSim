import { Button } from "@/components/ui/button";
import type { TutorModelCheck } from "@/hooks/use-tutor-model-check";
import { getStatusTextClass } from "@/lib/status-semantics";
import { useTutorLanguage } from "@/lib/tutor-language";
import { useTutorStrings, type TutorStrings } from "@/lib/tutor-strings";
import { TUTOR_MODEL_CHECK_MAX_REQUESTS, type TutorModelCheckResult } from "@shared/tutor";
import type { TutorLanguage } from "@shared/tutor-language";

const DATE_LOCALES: Readonly<Record<TutorLanguage, string>> = { de: "de-DE", en: "en-GB" };

function resultText(result: TutorModelCheckResult, language: TutorLanguage, texts: TutorStrings["settings"]["modelCheck"]): string {
  const date = new Date(result.checkedAt).toLocaleDateString(DATE_LOCALES[language]);
  if (result.passed) return texts.passed(date);
  return result.reason === "subject" ? texts.failedSubject(date) : texts.failedTechnical(date);
}

/** The shared result of the chosen model and the learner's own check of it (ADR 0013, LearningQuestions 7.3). */
export function TutorModelCheckSection({ model, result, check, disabled }: {
  readonly model: string;
  readonly result: TutorModelCheckResult | undefined;
  readonly check: TutorModelCheck;
  readonly disabled: boolean;
}) {
  const language = useTutorLanguage();
  const texts = useTutorStrings().settings.modelCheck;
  const { run } = check;
  const running = run?.status === "running" ? run : null;
  return (
    <div className="mt-2 flex flex-col items-start gap-2 text-ui-xs text-muted-foreground" data-testid="tutor-model-check">
      {result && <p data-testid="tutor-model-check-result">{resultText(result, language, texts)}</p>}
      {running ? (
        <>
          <output aria-live="polite" data-testid="tutor-model-check-progress">{texts.running(running.model, running.done, running.total)}</output>
          <Button type="button" variant="outline" size="sm" onClick={check.cancel} data-testid="tutor-model-check-cancel">{texts.cancel}</Button>
        </>
      ) : (
        <>
          <p id="tutor-model-check-note">{texts.note(TUTOR_MODEL_CHECK_MAX_REQUESTS)}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={disabled}
            aria-describedby="tutor-model-check-note"
            onClick={() => void check.start(model)}
            data-testid="tutor-model-check-start"
          >
            {result ? texts.again : texts.start}
          </Button>
        </>
      )}
      {run?.status === "failed" && run.model === model && (
        <p className={getStatusTextClass("error")} role="alert" data-testid="tutor-model-check-error">{run.message}</p>
      )}
    </div>
  );
}
