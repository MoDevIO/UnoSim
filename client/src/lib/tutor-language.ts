import { useSyncExternalStore } from "react";
import { isTutorLanguage, TUTOR_DEFAULT_LANGUAGE, type TutorLanguage } from "@shared/tutor-language";

/** The learner's Tutor language; German until the learner chooses another one. */
const STORAGE_KEY = "unoTutorLanguage";

let memoryValue: TutorLanguage = TUTOR_DEFAULT_LANGUAGE;
const listeners = new Set<() => void>();

export function readTutorLanguage(): TutorLanguage {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return isTutorLanguage(stored) ? stored : TUTOR_DEFAULT_LANGUAGE;
  } catch {
    return memoryValue;
  }
}

export function writeTutorLanguage(language: TutorLanguage): void {
  memoryValue = language;
  try { localStorage.setItem(STORAGE_KEY, language); } catch { /* Storage may be disabled. */ }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  // Another tab of the same browser may switch the language as well.
  const onStorage = (event: StorageEvent) => { if (event.key === STORAGE_KEY) listener(); };
  globalThis.addEventListener?.("storage", onStorage);
  return () => {
    listeners.delete(listener);
    globalThis.removeEventListener?.("storage", onStorage);
  };
}

/** The Tutor language, re-rendering when the learner switches it. */
export function useTutorLanguage(): TutorLanguage {
  return useSyncExternalStore(subscribe, readTutorLanguage, () => TUTOR_DEFAULT_LANGUAGE);
}

/** The request field: only a learner who chose another language than German sends it. */
export function tutorLanguageRequestField(): { language?: Exclude<TutorLanguage, "de"> } {
  const language = readTutorLanguage();
  return language === "de" ? {} : { language };
}
