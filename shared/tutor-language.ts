/**
 * The language the Tutor speaks with the learner. The rest of UnoSim is English; the Tutor defaults to German,
 * because its course content and its provider (KI:Connect) serve German universities.
 */
export const TUTOR_LANGUAGES = ["de", "en"] as const;
export type TutorLanguage = (typeof TUTOR_LANGUAGES)[number];
export const TUTOR_DEFAULT_LANGUAGE: TutorLanguage = "de";

export function isTutorLanguage(value: unknown): value is TutorLanguage {
  return typeof value === "string" && (TUTOR_LANGUAGES as readonly string[]).includes(value);
}
