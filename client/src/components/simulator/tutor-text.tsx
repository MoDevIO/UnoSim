import { useTutorStrings } from "@/lib/tutor-strings";

/** A teacher writes code terms in backticks. */
export function TutorText({ text }: { readonly text: string }) {
  let offset = 0;
  const parts = text.split("`").map((part, index) => {
    const start = offset;
    offset += part.length + 1;
    return index % 2 ? <code key={start} className="rounded-sm bg-muted px-1 py-0.5 font-normal text-[0.92em] [font-family:var(--font-code)]">{part}</code> : part;
  });
  return <>{parts}</>;
}

/** The provider as learners know it; an unknown one keeps its configured name. */
function providerName(provider: string): string {
  return provider === "kiconnect" ? "KI:connect.nrw" : provider;
}

/**
 * Who answers and what leaves the browser, before the first request (LearningQuestions 10.9): the provider,
 * the transmission of the current sketch, and that the access is the learner's personal one.
 */
export function TutorTransparencyNote({ provider, className = "" }: { readonly provider: string; readonly className?: string }) {
  const t = useTutorStrings();
  return (
    <p className={`text-ui-sm text-muted-foreground ${className}`} data-testid="tutor-transparency">
      {t.start.transparency(providerName(provider))}
    </p>
  );
}
