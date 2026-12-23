import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseApiError } from "@shared/api-error";
import { tutorModelCheckEventSchema, type TutorModelCheckEvent, type TutorModelCheckResult } from "@shared/tutor";
import type { TutorAccess } from "@/hooks/use-tutor-provider";
import { tutorErrorMessage } from "@/lib/tutor-core-strings";

/** What the settings show about the learner's own check; a finished one shows as the model's shared result. */
export type TutorModelCheckRun =
  | { readonly status: "running"; readonly model: string; readonly done: number; readonly total: number }
  | { readonly status: "failed"; readonly model: string; readonly message: string };

export interface TutorModelCheck {
  readonly run: TutorModelCheckRun | null;
  readonly start: (model: string) => Promise<void>;
  readonly cancel: () => void;
}

class ModelCheckFailure extends Error {}

/** The JSON lines of the running check; a line may arrive in several chunks. */
async function* checkEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<TutorModelCheckEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const lines = (pending + decoder.decode(value, { stream: true })).split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) if (line.trim()) yield tutorModelCheckEventSchema.parse(JSON.parse(line));
  }
}

async function requestCheck(access: TutorAccess, model: string, signal: AbortSignal, onProgress: (done: number, total: number) => void): Promise<TutorModelCheckResult> {
  const response = await fetch("/api/tutor/model-check", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...access, model }),
    signal,
  });
  if (!response.ok) throw new ModelCheckFailure(tutorErrorMessage(parseApiError(await response.json().catch(() => null))?.code));
  if (response.body) {
    for await (const event of checkEvents(response.body)) {
      if (event.type === "progress") onProgress(event.done, event.total);
      else if (event.type === "error") throw new ModelCheckFailure(tutorErrorMessage(event.code));
      else return { passed: event.passed, checkedAt: event.checkedAt, ...(event.reason ? { reason: event.reason } : {}) };
    }
  }
  // The connection ended before the result.
  throw new ModelCheckFailure(tutorErrorMessage("PROVIDER_UNAVAILABLE"));
}

/**
 * Checks a model with the learner's key (ADR 0013). The check goes on while the settings are closed; it stops
 * when the learner cancels it, changes the provider or the key, or leaves the page, because the key is bound to the open request.
 */
export function useTutorModelCheck(access: TutorAccess, onResult: (model: string, result: TutorModelCheckResult) => void): TutorModelCheck {
  const [run, setRun] = useState<TutorModelCheckRun | null>(null);
  const active = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    active.current?.abort();
    active.current = null;
    setRun(null);
  }, []);

  useEffect(() => cancel, [access, cancel]);

  const start = useCallback(async (model: string) => {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setRun({ status: "running", model, done: 0, total: 0 });
    try {
      const result = await requestCheck(access, model, controller.signal, (done, total) => {
        if (active.current === controller) setRun({ status: "running", model, done, total });
      });
      if (active.current !== controller) return;
      setRun(null);
      onResult(model, result);
    } catch (error) {
      if (active.current !== controller) return;
      setRun({ status: "failed", model, message: error instanceof ModelCheckFailure ? error.message : tutorErrorMessage(undefined) });
    } finally {
      if (active.current === controller) active.current = null;
      // Ends the request in every case, also after an unreadable line.
      controller.abort();
    }
  }, [access, onResult]);

  return useMemo(() => ({ run, start, cancel }), [run, start, cancel]);
}
