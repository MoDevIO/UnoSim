import { afterEach, expect, it, vi } from "vitest";
import { act, renderHook, waitFor } from "@testing-library/react";
import { useCodeActivityDiagram } from "@/hooks/use-code-activity-diagram";
import { fetchCodeActivityDiagram, type CodeActivityResult } from "@/lib/code-activity-api";
import type { TutorSketch } from "@/hooks/use-tutor";

vi.mock("@/lib/code-activity-api");
const fetchMock = vi.mocked(fetchCodeActivityDiagram);
const targets = [{ target: { kind: "sketch" as const }, label: "setup() / loop()" }];
const done = (message: string): CodeActivityResult => ({ kind: "unsupported", message, targets });
const deferred = () => {
  let resolve!: (value: CodeActivityResult | null) => void;
  const promise = new Promise<CodeActivityResult | null>((r) => { resolve = r; });
  return { promise, resolve };
};
afterEach(() => fetchMock.mockReset());

it("goes from loading to done for the sketch", async () => {
  fetchMock.mockResolvedValue(done("first"));
  const { result } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  expect(result.current.state).toEqual({ phase: "idle" });
  act(() => result.current.draw());
  expect(result.current.state).toMatchObject({ phase: "loading", target: { kind: "sketch" } });
  await waitFor(() => expect(result.current.state).toMatchObject({ phase: "done", result: { message: "first" } }));
});

it("aborts the first of two quick requests and ignores its late answer", async () => {
  const first = deferred();
  const second = deferred();
  fetchMock.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise);
  const { result } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  act(() => result.current.draw());
  act(() => result.current.draw());
  expect(fetchMock.mock.calls[0][2].aborted).toBe(true);
  expect(fetchMock.mock.calls[1][2].aborted).toBe(false);
  await act(async () => second.resolve(done("second")));
  await act(async () => first.resolve(done("first, late")));
  expect(result.current.state).toMatchObject({ phase: "done", result: { message: "second" } });
});

it("cancels: the signal is aborted and the state is no longer loading", () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  act(() => result.current.draw());
  act(() => result.current.cancel());
  expect(fetchMock.mock.calls[0][2].aborted).toBe(true);
  expect(result.current.state.phase).toBe("idle");
});

it("sends the sketch as it is at the time of each draw", async () => {
  fetchMock.mockResolvedValue(done("x"));
  const { result, rerender } = renderHook(({ sketch }) => useCodeActivityDiagram(sketch), { initialProps: { sketch: { code: "old" } as TutorSketch } });
  act(() => result.current.draw());
  rerender({ sketch: { code: "new" } });
  act(() => result.current.draw());
  await waitFor(() => expect(result.current.state.phase).toBe("done"));
  expect(fetchMock.mock.calls.map(([sketch]) => sketch.code)).toEqual(["old", "new"]);
});

it("keeps the known targets while the next request loads and draws the chosen target again", async () => {
  fetchMock.mockResolvedValueOnce(done("x")).mockReturnValue(new Promise(() => {}));
  const { result } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  act(() => result.current.draw());
  await waitFor(() => expect(result.current.state.phase).toBe("done"));
  const target = { kind: "function" as const, file: "main.ino", line: 3, name: "g" };
  act(() => result.current.draw(target));
  expect(result.current.state).toMatchObject({ phase: "loading", target, targets });
  act(() => result.current.draw());
  expect(fetchMock.mock.calls[2][1]).toEqual(target);
});

it("aborts the request when the component unmounts", () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  const { result, unmount } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  act(() => result.current.draw());
  unmount();
  expect(fetchMock.mock.calls[0][2].aborted).toBe(true);
});

it("draws the sketch again after the chosen function has disappeared from the targets", async () => {
  fetchMock.mockResolvedValue(done("The selected function no longer exists. Choose another one."));
  const { result } = renderHook(() => useCodeActivityDiagram({ code: "a" }));
  const target = { kind: "function" as const, file: "main.ino", line: 3, name: "g" };
  act(() => result.current.draw(target));
  await waitFor(() => expect(result.current.state.phase).toBe("done"));
  expect(result.current.state).toMatchObject({ target });
  act(() => result.current.draw());
  expect(fetchMock.mock.calls[1][1]).toEqual({ kind: "sketch" });
  await waitFor(() => expect(result.current.state).toMatchObject({ phase: "done", target: { kind: "sketch" } }));
});
