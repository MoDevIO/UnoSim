import type { TutorDiagnosticEvent } from "@shared/tutor-diagnostics";

/** Transport of a logged message: HTTP, the WebSocket, or the browser emulation's worker. */
export type DebugProtocol = "websocket" | "http" | "worker";

/** Who sent a logged message: the server, the page itself, or the browser emulation. */
export type DebugSender = "server" | "frontend" | "browser";

export interface DebugMessage {
  id: string;
  timestamp: Date;
  sender: DebugSender;
  type: string;
  content: string;
  protocol?: DebugProtocol;
  category?: "tutor";
  details?: TutorDiagnosticEvent;
}
