import { afterEach, describe, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { RuntimeKind } from "@shared/boards";
import { useCompileAndRun, type CompileAndRunParams } from "../../../client/src/hooks/use-compile-and-run";
import { apiRequest } from "../../../client/src/lib/query-client";
import { getRuntimeHub } from "../../../client/src/lib/runtime/runtime-hub";

vi.mock("@/lib/query-client", () => ({ apiRequest: vi.fn() }));

const SKETCH = "void setup() {} void loop() {}";

function buildParams(runtimeKind: RuntimeKind): CompileAndRunParams {
  return {
    editorRef: { current: null },
    tabs: [{ id: "first", name: "sketch.ino", content: SKETCH }],
    activeTabId: "first", code: SKETCH, runtimeKind,
    setSerialOutput: vi.fn(), clearSerialOutput: vi.fn(), setParserMessages: vi.fn(),
    setParserPanelDismissed: vi.fn(), resetPinUI: vi.fn(), setIoRegistry: vi.fn(),
    setIsModified: vi.fn(), setDebugMessages: vi.fn(), addDebugMessage: vi.fn(),
    ensureBackendConnected: vi.fn(() => true), isBackendUnreachableError: vi.fn(() => false),
    triggerErrorGlitch: vi.fn(), toast: vi.fn(), sendMessage: vi.fn(() => true),
    sendMessageImmediate: vi.fn(() => true), serialEventQueueRef: { current: [] },
    pendingPinConflicts: [], setPendingPinConflicts: vi.fn(),
  };
}

/** Clicks Start with one engine selected, selects the other while the compile runs, then lets the compile succeed. */
async function startAndSwitch(from: RuntimeKind, to: RuntimeKind) {
  let respond!: (response: Response) => void;
  vi.mocked(apiRequest).mockReturnValueOnce(new Promise<Response>((resolve) => { respond = resolve; }));
  // The emulator is still loading: the compile status has to be settled without it.
  const load = vi.spyOn(getRuntimeHub(), "load").mockReturnValue(new Promise(() => undefined));
  const params = buildParams(from);
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  const { result, rerender } = renderHook((p) => useCompileAndRun(p), { initialProps: params, wrapper });

  await act(async () => { result.current.handleCompileAndStart(); });
  expect(result.current.compilationStatus).toBe("compiling");
  rerender({ ...params, runtimeKind: to });
  await act(async () => {
    respond(Response.json({
      success: true, output: "compiled",
      artifact: { schemaVersion: 1, board: "uno", flashBase64: "AAAA", flashBytes: 3, sha256: "0".repeat(64), buildId: "build" },
    }));
  });
  await waitFor(() => expect(params.setIsModified).toHaveBeenCalledWith(false));
  const sentToServer = () => vi.mocked(params.sendMessageImmediate!).mock.calls.filter(([message]) => message.type === "start_simulation");
  return { result, load, sentToServer };
}

describe("useCompileAndRun: the engine becomes known while the start compiles", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    getRuntimeHub().setActive("host-mock");
  });

  it("ends the compile status when the run starts in the browser: no server message will", async () => {
    const { result, sentToServer } = await startAndSwitch("host-mock", "browser");

    expect(result.current.compilationStatus).toBe("success");
    expect(sentToServer()).toEqual([]);
  });

  it("leaves the compile status to the server when the run starts there", async () => {
    const { result, load, sentToServer } = await startAndSwitch("browser", "host-mock");

    expect(result.current.compilationStatus).toBe("compiling");
    expect(load).not.toHaveBeenCalled();
    expect(sentToServer()).toHaveLength(1);
  });
});
