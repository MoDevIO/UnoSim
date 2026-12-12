import { z } from "@shared/zod";

/**
 * The draft of the sketch (decision D-2): the files and the active file, kept in the tab's
 * `sessionStorage`. It survives a reload and a crash of the tab and is gone when the tab closes, so
 * nothing stays on a shared school computer. The board is not part of it: the board choice is a setting.
 */
export const SKETCH_DRAFT_KEY = "unoSketchDraft";
export const SKETCH_DRAFT_VERSION = 1;
/** Above this many characters of the serialized draft nothing is stored (browsers allow about 5 MB per origin). */
export const SKETCH_DRAFT_MAX_CHARS = 512 * 1024;

const draftFileSchema = z.object({
  name: z.string(),
  path: z.optional(z.string()),
  content: z.string(),
});

const draftEnvelopeSchema = z.object({
  version: z.literal(SKETCH_DRAFT_VERSION),
  files: z.array(draftFileSchema),
  activeIndex: z.number(),
});

export type SketchDraftFile = z.infer<typeof draftFileSchema>;

export interface SketchDraft {
  readonly files: readonly SketchDraftFile[];
  /** Index of the active file in `files`. */
  readonly activeIndex: number;
}

export type SketchDraftSaveResult = "saved" | "too-large" | "unavailable";

/** sessionStorage, or undefined when the browser blocks access to it (privacy mode, sandboxed frame). */
function draftStorage(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
}

/** Stores the draft. A draft above the size cap is not stored and the older one is dropped, so a restore never shows stale code. */
export function saveSketchDraft(draft: SketchDraft): SketchDraftSaveResult {
  const storage = draftStorage();
  if (!storage) return "unavailable";
  const serialized = JSON.stringify({ version: SKETCH_DRAFT_VERSION, files: draft.files, activeIndex: draft.activeIndex });
  try {
    if (serialized.length > SKETCH_DRAFT_MAX_CHARS) {
      storage.removeItem(SKETCH_DRAFT_KEY);
      return "too-large";
    }
    storage.setItem(SKETCH_DRAFT_KEY, serialized);
    return "saved";
  } catch {
    // Blocked storage or an exceeded quota.
    return "unavailable";
  }
}

/** The stored draft, or null when there is none, it is unreadable, from another version, or holds no file. */
export function loadSketchDraft(): SketchDraft | null {
  const storage = draftStorage();
  if (!storage) return null;
  let raw: string | null;
  try {
    raw = storage.getItem(SKETCH_DRAFT_KEY);
  } catch {
    return null;
  }
  if (raw === null || raw.length > SKETCH_DRAFT_MAX_CHARS) return null;
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = draftEnvelopeSchema.safeParse(parsedJson);
  if (!parsed.success || parsed.data.files.length === 0) return null;
  const { files, activeIndex } = parsed.data;
  const validIndex = Number.isInteger(activeIndex) && activeIndex >= 0 && activeIndex < files.length;
  return { files, activeIndex: validIndex ? activeIndex : 0 };
}

export function clearSketchDraft(): void {
  try {
    draftStorage()?.removeItem(SKETCH_DRAFT_KEY);
  } catch {
    // Blocked storage holds no draft.
  }
}
