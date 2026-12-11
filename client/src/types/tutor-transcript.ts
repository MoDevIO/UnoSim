import type { TutorDialogTurn } from "@shared/tutor";
import type { TutorReferenceView } from "@shared/tutor-support";

export type TutorTranscriptContent =
  | { readonly kind: "turn"; readonly turn: TutorDialogTurn; readonly assisted?: true }
  | { readonly kind: "clarification"; readonly question: string; readonly text: string; readonly learnerText?: string }
  | { readonly kind: "hint"; readonly question: string; readonly text: string; readonly learnerText?: string }
  | { readonly kind: "reference"; readonly question: string; readonly reference: TutorReferenceView }
  | { readonly kind: "skip"; readonly question: string };

/** A transcript entry with the id the view uses as its key. */
export type TutorTranscriptEntry = TutorTranscriptContent & { readonly id: string };
