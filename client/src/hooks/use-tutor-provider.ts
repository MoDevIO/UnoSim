import { useCallback, useMemo, useState } from "react";
import { DEFAULT_TUTOR_PROVIDER, isTutorProviderId, type TutorProviderId, type TutorProviderInfo } from "@shared/tutor-providers";
import { readSetting, TUTOR_PROVIDER_SETTING, writeSetting } from "@/lib/settings-store";

/** Where a Tutor request goes and with which key; one value, so a key never travels with another provider. */
export interface TutorAccess {
  readonly credential: string;
  /** Absent for KI:connect, the provider of a request that names none. */
  readonly provider?: TutorProviderId;
}

/** The learner's provider while the server offers it, else KI:connect, else the first offered one. */
function providerInUse(offered: readonly TutorProviderInfo[], chosen: TutorProviderId): TutorProviderId {
  const offers = (id: TutorProviderId) => offered.some((provider) => provider.id === id);
  if (offers(chosen)) return chosen;
  return offers(DEFAULT_TUTOR_PROVIDER) ? DEFAULT_TUTOR_PROVIDER : offered[0]?.id ?? DEFAULT_TUTOR_PROVIDER;
}

/** The provider the learner chose (ADR 0013). The browser remembers the choice, never the key. */
export function useTutorProvider(credential: string, onChange: () => void) {
  const [offered, setOffered] = useState<readonly TutorProviderInfo[]>([]);
  const [provider, setProvider] = useState<TutorProviderId>(DEFAULT_TUTOR_PROVIDER);

  const applyProvider = useCallback((next: TutorProviderId) => {
    if (next === provider) return;
    setProvider(next);
    onChange();
  }, [onChange, provider]);

  /** Takes the server's list; one without `tutorProviders` serves KI:connect only. */
  const offerProviders = useCallback((list: unknown) => {
    const known = Array.isArray(list) ? (list as TutorProviderInfo[]).filter(({ id }) => isTutorProviderId(id)) : [];
    setOffered(known);
    applyProvider(providerInUse(known, readSetting(TUTOR_PROVIDER_SETTING)));
  }, [applyProvider]);

  const chooseProvider = useCallback((next: TutorProviderId) => {
    writeSetting(TUTOR_PROVIDER_SETTING, next);
    applyProvider(next);
  }, [applyProvider]);

  const access = useMemo<TutorAccess>(
    () => ({ credential, ...(provider === DEFAULT_TUTOR_PROVIDER ? {} : { provider }) }),
    [credential, provider],
  );
  const config = useMemo(() => ({ provider, providers: offered }), [offered, provider]);
  return { access, config, offerProviders, chooseProvider };
}
