import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import {
  SERIAL_DROPPED_MARKER,
  WS_BACKPRESSURE_BYTES,
  WsOutputBuffer,
} from "../../../server/routes/simulation/ws-output-buffer";

type Sent = { type: string; data?: string; states?: Array<{ pin: number; stateType: string; value: number }> };

function fakeClient() {
  const sent: Sent[] = [];
  const client = {
    readyState: WebSocket.OPEN,
    bufferedAmount: 0,
    send: vi.fn((raw: string) => {
      sent.push(JSON.parse(raw) as Sent);
    }),
  };
  // Only the fields the buffer reads are faked.
  return { client, ws: client as unknown as WebSocket, sent };
}

describe("WsOutputBuffer under backpressure", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("sends serial output and pin batches unchanged while the client keeps up", () => {
    const { ws, sent } = fakeClient();
    const buffer = new WsOutputBuffer();
    buffer.sendSerialOutputBatched(ws, "hello");
    buffer.flushSerialOutputBuffer(ws);
    buffer.sendPinStateBatch(ws, { states: [{ pin: 13, stateType: "value", value: 1 }], timestamp: 1 });

    expect(sent).toEqual([
      { type: "serial_output", data: "hello\n", isComplete: true },
      { type: "pin_state_batch", states: [{ pin: 13, stateType: "value", value: 1 }], timestamp: 1 },
    ]);
  });

  it("drops serial output while the client is behind and marks the gap once it catches up", () => {
    const { client, ws, sent } = fakeClient();
    const buffer = new WsOutputBuffer();
    client.bufferedAmount = WS_BACKPRESSURE_BYTES + 1;
    buffer.sendSerialOutputBatched(ws, "lost 1");
    buffer.flushSerialOutputBuffer(ws);
    buffer.sendSerialOutputBatched(ws, "lost 2");
    buffer.flushSerialOutputBuffer(ws);
    expect(sent).toEqual([]);

    client.bufferedAmount = 0;
    buffer.sendSerialOutputBatched(ws, "back");
    buffer.flushSerialOutputBuffer(ws);
    buffer.sendSerialOutputBatched(ws, "next");
    buffer.flushSerialOutputBuffer(ws);

    expect(sent.map((message) => message.data)).toEqual([`${SERIAL_DROPPED_MARKER}back\n`, "next\n"]);
  });

  it("merges pin batches to the latest state per pin while the client is behind", async () => {
    const { client, ws, sent } = fakeClient();
    const buffer = new WsOutputBuffer();
    client.bufferedAmount = WS_BACKPRESSURE_BYTES + 1;
    buffer.sendPinStateBatch(ws, { states: [{ pin: 13, stateType: "value", value: 1 }, { pin: 2, stateType: "mode", value: 1 }], timestamp: 1 });
    buffer.sendPinStateBatch(ws, { states: [{ pin: 13, stateType: "value", value: 0 }], timestamp: 2 });
    await vi.advanceTimersByTimeAsync(200);
    expect(sent).toEqual([]);

    client.bufferedAmount = 0;
    await vi.advanceTimersByTimeAsync(60);

    expect(sent).toEqual([
      {
        type: "pin_state_batch",
        states: [{ pin: 2, stateType: "mode", value: 1 }, { pin: 13, stateType: "value", value: 0 }],
        timestamp: 2,
      },
    ]);
  });

  it("forgets merged pin states of a client that leaves", async () => {
    const { client, ws, sent } = fakeClient();
    const buffer = new WsOutputBuffer();
    client.bufferedAmount = WS_BACKPRESSURE_BYTES + 1;
    buffer.sendPinStateBatch(ws, { states: [{ pin: 13, stateType: "value", value: 1 }], timestamp: 1 });
    buffer.clearClient(ws);
    client.bufferedAmount = 0;
    await vi.advanceTimersByTimeAsync(200);
    expect(sent).toEqual([]);
  });
});
