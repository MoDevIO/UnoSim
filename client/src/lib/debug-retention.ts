import type { DebugMessage } from "@/types/debug-message";
export function retainTutorDebugMessages(messages: DebugMessage[]): DebugMessage[] {
  return messages.filter((message) => message.category === "tutor");
}
