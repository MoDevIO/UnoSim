import { retainTutorDebugMessages } from "@/lib/debug-retention";
import { readTutorDebugMessage } from "@/lib/tutor-diagnostic-events";
import { useState, useEffect, useRef, useCallback } from "react";
import { generateUuidV4 } from "@/lib/uuid";
import { DEBUG_MODE_SETTING, useSetting } from "@/lib/settings-store";
import type { DebugMessage, DebugProtocol, DebugSender } from "@/types/debug-message";



export function useDebugConsole(activeOutputTab: string) {
  const debugMode = useSetting(DEBUG_MODE_SETTING);

  const [{ messages: debugMessages, dropped: debugDroppedCount }, setLog] = useState<{ messages: DebugMessage[]; dropped: number }>({ messages: [], dropped: 0 });
  const setDebugMessages = useCallback<React.Dispatch<React.SetStateAction<DebugMessage[]>>>((value) => {
    setLog((previous) => {
      const messages = typeof value === "function" ? value(previous.messages) : value;
      return { messages: messages.slice(-500), dropped: Array.isArray(value) && value.length === 0 ? 0 : previous.dropped + Math.max(0, messages.length - 500) };
    });
  }, []);
  const resetSimulationDebugMessages = useCallback(() => setDebugMessages(retainTutorDebugMessages), [setDebugMessages]);
  const [debugMessageFilter, setDebugMessageFilter] = useState<string>("");
  const [debugViewMode, setDebugViewMode] = useState<"table" | "tiles">("table");
  const debugMessagesContainerRef = useRef<HTMLDivElement | null>(null);

  const addDebugMessage = useCallback(
    (
      sender: DebugSender,
      type: string,
      content: string,
      protocol?: DebugProtocol,
    ) => {
      // Only collect debug messages if debug mode is enabled
      if (!debugMode) return;

      const message: DebugMessage = {
        id: `${Date.now()}-${generateUuidV4()}`,
        timestamp: new Date(),
        sender,
        type,
        content,
        protocol,
      };
      setDebugMessages((prev) => {
        const updated = [...prev, message];
        // Keep last 500 messages to avoid memory issues
        return updated;
      });
    },
    [debugMode, setDebugMessages],
  );

  useEffect(() => {
    if (!debugMode) return;
    const receive = (event: Event) => {
      const message = readTutorDebugMessage((event as CustomEvent<unknown>).detail);
      if (message) setDebugMessages((previous) => [...previous, message]);
    };
    document.addEventListener("tutor-diagnostic", receive);
    return () => document.removeEventListener("tutor-diagnostic", receive);
  }, [debugMode, setDebugMessages]);

  // Auto-scroll debug console to latest message
  useEffect(() => {
    if (activeOutputTab === "debug" && debugMessagesContainerRef.current) {
      requestAnimationFrame(() => {
        debugMessagesContainerRef.current?.scrollTo(
          0,
          debugMessagesContainerRef.current.scrollHeight,
        );
      });
    }
  }, [debugMessages, activeOutputTab]);

  return {
    debugMode,
    debugMessages,
    debugDroppedCount,
    resetSimulationDebugMessages,
    setDebugMessages,
    debugMessageFilter,
    setDebugMessageFilter,
    debugViewMode,
    setDebugViewMode,
    debugMessagesContainerRef,
    addDebugMessage,
  };
}
