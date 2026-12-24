import type { TutorConfig, TutorPanelState } from "@/hooks/use-tutor";
import { useTutorStrings } from "@/lib/tutor-strings";
import { DEFAULT_TUTOR_PROVIDER, isTutorProviderId } from "@shared/tutor-providers";
import { Select } from "@/components/ui/select";

/** What the learner answers for at the chosen provider, with the link to its terms (ADR 0013). */
export function TutorProviderTerms({ config, id }: { readonly config: TutorConfig; readonly id?: string }) {
  const texts = useTutorStrings().settings.provider;
  const current = config.providers?.find(({ id: offered }) => offered === config.provider);
  if (!current) return null;
  return (
    <p id={id} className="text-ui-xs text-muted-foreground" data-testid="tutor-provider-note">
      {texts.responsibility} {current.id === DEFAULT_TUTOR_PROVIDER ? "" : `${texts.subscription} `}
      <a className="underline" href={current.termsUrl} target="_blank" rel="noreferrer">{texts.terms(current.name)}</a>
    </p>
  );
}

/**
 * The provider choice with its terms and what the learner answers for (ADR 0013, LearningQuestions 10.9).
 * An instance that offers KI:connect only has nothing to choose and shows nothing.
 */
export function TutorProviderField({ tutor, labelClass }: { readonly tutor: TutorPanelState; readonly labelClass: string }) {
  const texts = useTutorStrings().settings.provider;
  const providers = tutor.config.providers ?? [];
  const current = providers.find(({ id }) => id === tutor.config.provider);
  if (!current || (providers.length === 1 && current.id === DEFAULT_TUTOR_PROVIDER)) return null;
  return (
    <div data-testid="tutor-provider-field">
      <label htmlFor="tutor-provider" className={labelClass}>{texts.label}</label>
      <Select
        id="tutor-provider"
        value={current.id}
        onChange={(event) => { if (isTutorProviderId(event.target.value)) tutor.setProvider?.(event.target.value); }}
        aria-describedby="tutor-provider-note"
        className="mt-1 w-full"
      >
        {providers.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
      </Select>
      <div className="mt-1"><TutorProviderTerms config={tutor.config} id="tutor-provider-note" /></div>
    </div>
  );
}
