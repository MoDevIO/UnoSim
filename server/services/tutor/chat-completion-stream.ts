import { TutorProviderError } from "./llm-provider";

/** At most this many bytes of a streamed answer are read; a Tutor answer is a few kilobytes (ADR 0012, P6). */
const MAX_STREAM_BYTES = 2 * 1024 * 1024;
const DATA_PREFIX = "data:";
const DONE = "[DONE]";

interface StreamState {
  model?: string;
  content: string;
  finished: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

/** Applies one `data:` payload; an `error` event means the provider gave up while answering. */
function applyEvent(state: StreamState, data: string): void {
  if (data === DONE) {
    state.finished = true;
    return;
  }
  let event: unknown;
  try {
    event = JSON.parse(data);
  } catch {
    throw new TutorProviderError("invalid-response");
  }
  if (!isRecord(event)) throw new TutorProviderError("invalid-response");
  if (event.error !== undefined) throw new TutorProviderError("provider-unavailable");
  if (typeof event.model === "string" && event.model.length > 0) state.model ??= event.model;
  const [choice] = Array.isArray(event.choices) ? event.choices : [];
  if (!isRecord(choice)) return;
  if (isRecord(choice.delta) && typeof choice.delta.content === "string") state.content += choice.delta.content;
  if (typeof choice.finish_reason === "string") state.finished = true;
}

/**
 * Reads an OpenAI-compatible chat completion sent as server-sent events and returns it in the shape of a
 * non-streamed one, `{ model, choices: [{ message: { content } }] }`. `onFirstEvent` runs once, on the
 * first `data:` line of any kind: a model that sends role or reasoning chunks is alive (ADR 0012, P6;
 * KI:connect sends `delta.reasoning` before the content for some models, measured 2026-12-21).
 * A stream that ends before `[DONE]` or a finish reason, or that is malformed, is `invalid-response`.
 */
export async function readChatCompletionStream(
  body: ReadableStream<Uint8Array>,
  onFirstEvent: () => void,
): Promise<unknown> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  const state: StreamState = { content: "", finished: false };
  let buffered = "";
  let bytes = 0;
  let seenEvent = false;

  const handleLine = (rawLine: string) => {
    const line = rawLine.trim();
    if (!line.startsWith(DATA_PREFIX)) return;
    if (!seenEvent) {
      seenEvent = true;
      onFirstEvent();
    }
    applyEvent(state, line.slice(DATA_PREFIX.length).trim());
  };

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > MAX_STREAM_BYTES) throw new TutorProviderError("invalid-response");
      buffered += decoder.decode(value, { stream: true });
      let newline = buffered.indexOf("\n");
      while (newline >= 0) {
        handleLine(buffered.slice(0, newline));
        buffered = buffered.slice(newline + 1);
        newline = buffered.indexOf("\n");
      }
    }
    buffered += decoder.decode();
    if (buffered.length > 0) handleLine(buffered);
  } catch (error) {
    // Stop the transfer; the rest of a failed answer is not needed.
    await reader.cancel().catch(() => undefined);
    throw error;
  } finally {
    reader.releaseLock();
  }

  if (!state.finished) throw new TutorProviderError("invalid-response");
  return {
    ...(state.model === undefined ? {} : { model: state.model }),
    choices: [{ message: { content: state.content } }],
  };
}
