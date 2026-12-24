import type { TutorConfig } from "@/hooks/use-tutor";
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

/** The provider as learners know it; before the server's list arrives it is KI:connect. */
export function providerName({ provider, providers = [] }: TutorConfig): string {
  return providers.find(({ id }) => id === provider)?.name ?? (provider === "kiconnect" ? "KI:connect.nrw" : provider);
}

/**
 * Who answers and what leaves the browser, before the first request (LearningQuestions 10.9): the provider,
 * the transmission of the current sketch, also beyond a broker, and that the access is the learner's personal one.
 */
export function TutorTransparencyNote({ config, className = "" }: { readonly config: TutorConfig; readonly className?: string }) {
  const t = useTutorStrings();
  const name = providerName(config);
  const broker = config.providers?.some(({ id, broker: passesOn }) => id === config.provider && passesOn);
  return (
    <p className={`text-ui-sm text-muted-foreground ${className}`} data-testid="tutor-transparency">
      {t.start.transparency(name)}{broker ? ` ${t.start.broker(name)}` : ""}
    </p>
  );
}
