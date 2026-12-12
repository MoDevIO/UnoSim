import { WebSocket } from "ws";
import { WSMessageType, type ServerToClientWSMessage } from "@shared/schema";
import type { PinStateChange } from "@shared/types/arduino.types";

/**
 * Above this many bytes waiting in a client's socket the client is not keeping up (slow link, busy tab).
 * Pin states are then merged to the latest value per pin and serial output is dropped, so the server's
 * memory for that client stays bounded; the client sees a marker where output is missing.
 */
export const WS_BACKPRESSURE_BYTES = 1024 * 1024;

/** Shown in the serial monitor where output was dropped because the client fell behind. */
export const SERIAL_DROPPED_MARKER = "\n[UnoSim: serial output dropped – the connection is too slow]\n";

/** How often merged pin states are offered again while the client is behind. */
const PIN_RETRY_MS = 50;

type SerialBufferState = {
  lines: Array<{ data: string; isComplete: boolean }>;
  flushTimer: NodeJS.Timeout | null;
  /** Output was dropped since the last delivered message; the next delivery starts with the marker. */
  dropped: boolean;
};

type PinStateEntry = { pin: number; stateType: PinStateChange; value: number };

type PendingPins = {
  /** Latest state per pin and kind, in the order of their last change. */
  states: Map<string, PinStateEntry>;
  timestamp: number;
  retryTimer: NodeJS.Timeout | null;
};

export function sendMessageToClient(
  ws: WebSocket,
  message: ServerToClientWSMessage,
): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(message));
  }
}

const isCongested = (ws: WebSocket): boolean => ws.bufferedAmount > WS_BACKPRESSURE_BYTES;

export class WsOutputBuffer {
  private readonly clientSerialBuffers = new Map<WebSocket, SerialBufferState>();
  private readonly pendingPins = new Map<WebSocket, PendingPins>();

  sendSerialOutputBatched(
    ws: WebSocket,
    line: string,
    isComplete?: boolean,
  ): void {
    let bufferState = this.clientSerialBuffers.get(ws);
    bufferState ??= { lines: [], flushTimer: null, dropped: false };
    this.clientSerialBuffers.set(ws, bufferState);

    bufferState.lines.push({ data: line, isComplete: isComplete ?? true });
    bufferState.flushTimer ??= setTimeout(() => {
      this.flushSerialOutputBuffer(ws);
    }, 50);
  }

  flushSerialOutputBuffer(ws: WebSocket): void {
    const bufferState = this.clientSerialBuffers.get(ws);
    if (!bufferState || bufferState.lines.length === 0) {
      return;
    }

    bufferState.flushTimer = null;
    const combinedData = bufferState.lines
      .map((lineObj) => (lineObj.isComplete ? `${lineObj.data}\n` : lineObj.data))
      .join("");
    const lastLine = bufferState.lines.at(-1);
    const finalIsComplete = lastLine?.isComplete ?? true;
    bufferState.lines = [];

    if (isCongested(ws)) {
      bufferState.dropped = true;
      return;
    }
    const data = bufferState.dropped ? `${SERIAL_DROPPED_MARKER}${combinedData}` : combinedData;
    bufferState.dropped = false;
    sendMessageToClient(ws, {
      type: WSMessageType.SERIAL_OUTPUT,
      data,
      isComplete: finalIsComplete,
    });
  }

  /** Sends a pin state batch; while the client is behind, batches are merged to the latest state per pin. */
  sendPinStateBatch(ws: WebSocket, batch: { states: PinStateEntry[]; timestamp: number }): void {
    const pending = this.pendingPins.get(ws);
    if (!pending && !isCongested(ws)) {
      sendMessageToClient(ws, { type: WSMessageType.PIN_STATE_BATCH, states: batch.states, timestamp: batch.timestamp });
      return;
    }
    const merged = pending ?? { states: new Map<string, PinStateEntry>(), timestamp: batch.timestamp, retryTimer: null };
    for (const state of batch.states) {
      const key = `${state.pin}:${state.stateType}`;
      merged.states.delete(key); // re-insert: the order follows the last change
      merged.states.set(key, state);
    }
    merged.timestamp = batch.timestamp;
    this.pendingPins.set(ws, merged);
    this.flushPendingPins(ws);
  }

  private flushPendingPins(ws: WebSocket): void {
    const pending = this.pendingPins.get(ws);
    if (!pending) return;
    if (isCongested(ws)) {
      pending.retryTimer ??= setTimeout(() => {
        pending.retryTimer = null;
        this.flushPendingPins(ws);
      }, PIN_RETRY_MS);
      return;
    }
    if (pending.retryTimer) clearTimeout(pending.retryTimer);
    this.pendingPins.delete(ws);
    sendMessageToClient(ws, {
      type: WSMessageType.PIN_STATE_BATCH,
      states: [...pending.states.values()],
      timestamp: pending.timestamp,
    });
  }

  clearClient(ws: WebSocket): void {
    const bufferState = this.clientSerialBuffers.get(ws);
    if (bufferState?.flushTimer) {
      clearTimeout(bufferState.flushTimer);
    }
    this.clientSerialBuffers.delete(ws);
    const pending = this.pendingPins.get(ws);
    if (pending?.retryTimer) clearTimeout(pending.retryTimer);
    this.pendingPins.delete(ws);
  }
}
