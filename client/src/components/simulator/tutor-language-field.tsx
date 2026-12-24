import { Select } from "@/components/ui/select";
import { useTutorLanguage, writeTutorLanguage } from "@/lib/tutor-language";
import { useTutorStrings } from "@/lib/tutor-strings";
import { isTutorLanguage, TUTOR_LANGUAGES, type TutorLanguage } from "@shared/tutor-language";
import { SETTING_LABEL } from "./tutor-setting-parts";

/** Each language in its own words, so that a learner who does not read the current one still finds theirs. */
const LANGUAGE_NAMES: Readonly<Record<TutorLanguage, string>> = { de: "Deutsch", en: "English" };

/** The Tutor's own language (LearningQuestions 10.11). */
export function TutorLanguageField() {
  const t = useTutorStrings();
  return (
    <div>
      <label htmlFor="tutor-language" className={SETTING_LABEL}>{t.settings.language}</label>
      <Select
        id="tutor-language"
        value={useTutorLanguage()}
        onChange={(event) => { if (isTutorLanguage(event.target.value)) writeTutorLanguage(event.target.value); }}
        className="mt-1 w-full"
        data-testid="tutor-language"
      >
        {TUTOR_LANGUAGES.map((option) => <option key={option} value={option} lang={option}>{LANGUAGE_NAMES[option]}</option>)}
      </Select>
    </div>
  );
}
