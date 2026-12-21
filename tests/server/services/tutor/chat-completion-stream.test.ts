import { describe, expect, it, vi } from "vitest";
import { readChatCompletionStream } from "../../../../server/services/tutor/chat-completion-stream";

/** A body that delivers `parts` as separate reads, as a network stream may split them anywhere. */
function bodyOf(...parts: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const part of parts) controller.enqueue(encoder.encode(part));
      controller.close();
    },
  });
}

const chunk = (delta: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  `data: ${JSON.stringify({ model: "gpt-5.6-luna-2026-07-09", choices: [{ index: 0, delta, ...extra }] })}\n\n`;

describe("readChatCompletionStream", () => {
  it("joins the content deltas into the shape of a non-streamed completion", async () => {
    const onFirstEvent = vi.fn();
    const result = await readChatCompletionStream(bodyOf(
      chunk({ role: "assistant", content: "" }),
      chunk({ content: "{\"question\":" }),
      chunk({ content: "\"Was passiert?\"}" }),
      chunk({}, { finish_reason: "stop" }),
      "data: [DONE]\n\n",
    ), onFirstEvent);

    expect(result).toEqual({ model: "gpt-5.6-luna-2026-07-09", choices: [{ message: { content: "{\"question\":\"Was passiert?\"}" } }] });
    expect(onFirstEvent).toHaveBeenCalledOnce();
  });

  it("reassembles lines split across reads and accepts CRLF, comments and reasoning chunks", async () => {
    const onFirstEvent = vi.fn();
    const text = `: keep-alive\r\n${chunk({ reasoning: "Ich überlege." })}${chunk({ content: "Hallo" })}data: [DONE]\r\n`;
    const parts = [text.slice(0, 7), text.slice(7, 40), text.slice(40, 41), text.slice(41)];

    const result = await readChatCompletionStream(bodyOf(...parts), onFirstEvent);

    expect(result).toEqual({ model: "gpt-5.6-luna-2026-07-09", choices: [{ message: { content: "Hallo" } }] });
    expect(onFirstEvent).toHaveBeenCalledOnce();
  });

  it("does not count a comment line as the first event", async () => {
    const onFirstEvent = vi.fn();
    await expect(readChatCompletionStream(bodyOf(": keep-alive\n\n"), onFirstEvent))
      .rejects.toMatchObject({ kind: "invalid-response" });
    expect(onFirstEvent).not.toHaveBeenCalled();
  });

  it("accepts a finish reason without [DONE] and a last line without a newline", async () => {
    const result = await readChatCompletionStream(bodyOf(chunk({ content: "Hallo" }), chunk({}, { finish_reason: "stop" }).trimEnd()), vi.fn());
    expect(result).toEqual({ model: "gpt-5.6-luna-2026-07-09", choices: [{ message: { content: "Hallo" } }] });
  });

  it("leaves the model out when no event names it", async () => {
    const result = await readChatCompletionStream(bodyOf(
      `data: ${JSON.stringify({ choices: [{ delta: { content: "Hallo" } }] })}\n`,
      "data: [DONE]\n",
    ), vi.fn());
    expect(result).toEqual({ choices: [{ message: { content: "Hallo" } }] });
  });

  it("rejects a stream that ends before it is finished", async () => {
    await expect(readChatCompletionStream(bodyOf(chunk({ content: "Hal" })), vi.fn()))
      .rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("rejects malformed event data", async () => {
    await expect(readChatCompletionStream(bodyOf("data: {not json\n", "data: [DONE]\n"), vi.fn()))
      .rejects.toMatchObject({ kind: "invalid-response" });
    await expect(readChatCompletionStream(bodyOf("data: 42\n", "data: [DONE]\n"), vi.fn()))
      .rejects.toMatchObject({ kind: "invalid-response" });
  });

  it("reports an error event as an unavailable provider", async () => {
    await expect(readChatCompletionStream(bodyOf(
      chunk({ content: "Hal" }),
      `data: ${JSON.stringify({ error: { message: "upstream failed" } })}\n`,
    ), vi.fn())).rejects.toMatchObject({ kind: "provider-unavailable" });
  });

  it("stops reading an oversized stream", async () => {
    const encoder = new TextEncoder();
    const piece = encoder.encode(chunk({ content: "x".repeat(64 * 1024) }));
    let sent = 0;
    const cancel = vi.fn();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        sent += 1;
        controller.enqueue(piece);
        if (sent > 100) controller.close();
      },
      cancel,
    });

    await expect(readChatCompletionStream(body, vi.fn())).rejects.toMatchObject({ kind: "invalid-response" });
    expect(cancel).toHaveBeenCalledOnce();
    expect(sent).toBeLessThan(100);
  });
});
