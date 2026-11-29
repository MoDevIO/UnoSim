import { type TutorCoreStrings, tutorCoreStrings } from "./tutor-core-strings";

export type TutorQuestionVisualState =
  | "idle"
  | "generating"
  | "waiting"
  | "evaluating"
  | "error";

export type TutorQuestionVisualAnimation = Exclude<TutorQuestionVisualState, "idle">;

export interface TutorQuestionVisualInput {
  readonly tutorReady: boolean;
  readonly question: unknown;
  readonly isLoading: boolean;
  readonly error: string | null;
  /** The labels in the Tutor language; the one chosen right now when left out. */
  readonly labels?: TutorCoreStrings["status"];
}

export interface TutorQuestionVisualTreatment {
  readonly state: TutorQuestionVisualState;
  readonly label: string;
  readonly status: "bright" | "error";
  readonly animation?: TutorQuestionVisualAnimation;
}

/** Derives the Tutor header treatment from existing state without changing Tutor behavior. */
export function getTutorQuestionVisualState({
  tutorReady,
  question,
  isLoading,
  error,
  labels = tutorCoreStrings().status,
}: TutorQuestionVisualInput): TutorQuestionVisualTreatment {
  let state: TutorQuestionVisualState;
  if (error) {
    state = "error";
  } else if (isLoading && question === null) {
    state = "generating";
  } else if (isLoading) {
    state = "evaluating";
  } else if (question === null) {
    state = "idle";
  } else {
    state = "waiting";
  }

  switch (state) {
    case "generating":
      return {
        state,
        label: labels.generating,
        status: "bright",
        animation: state,
      };
    case "waiting":
      return {
        state,
        label: labels.waiting,
        status: "bright",
        animation: state,
      };
    case "evaluating":
      return {
        state,
        label: labels.evaluating,
        status: "bright",
        animation: state,
      };
    case "error":
      return {
        state,
        label: labels.error,
        status: "error",
        animation: state,
      };
    case "idle":
      return {
        state,
        label: tutorReady ? labels.ready : labels.notSetUp,
        status: "bright",
      };
  }
}
