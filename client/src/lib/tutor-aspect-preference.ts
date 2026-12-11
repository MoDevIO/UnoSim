import { readSetting, TUTOR_ASPECT_PLANNING_SETTING, writeSetting } from "@/lib/settings-store";

/** The learner's choice whether the Tutor plans by the aspects of the sketch; on until switched off. */
export function readTutorAspectPlanning(): boolean {
  return readSetting(TUTOR_ASPECT_PLANNING_SETTING);
}

export function writeTutorAspectPlanning(enabled: boolean): void {
  writeSetting(TUTOR_ASPECT_PLANNING_SETTING, enabled);
}

/** The request field: only a learner who switched planning by aspects off sends it. */
export function aspectPlanningRequestField(): { aspectPlanning?: false } {
  return readTutorAspectPlanning() ? {} : { aspectPlanning: false };
}
