import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useLibraryExample } from "../../../client/src/hooks/use-library-example";

const example = {
  title: "Servo sweep",
  files: [{ name: "sweep.ino", content: "void setup(){}\nvoid loop(){}" }],
  libraries: [{ name: "Servo", version: "1.2.2" }],
};

function setup({ body = example as unknown, ok = true, unchanged = true, fails = false } = {}) {
  const dismiss = vi.fn();
  const toast = vi.fn(() => ({ dismiss }));
  const loadExample = vi.fn();
  const replaceLibraries = vi.fn();
  const fetcher = vi.fn(async () => {
    if (fails) throw new Error("offline");
    return new Response(JSON.stringify(body), { status: ok ? 200 : 404 });
  }) as unknown as typeof fetch;
  const { result } = renderHook(() =>
    useLibraryExample({ markProject: () => () => unchanged, loadExample, replaceLibraries, toast, fetcher }),
  );
  return { open: result.current, toast, dismiss, loadExample, replaceLibraries, fetcher };
}

describe("useLibraryExample", () => {
  it("replaces files and libraries together", async () => {
    const { open, fetcher, loadExample, replaceLibraries, toast, dismiss } = setup();
    await open("servo/sweep");
    expect(fetcher).toHaveBeenCalledWith("/api/examples/servo%2Fsweep");
    expect(loadExample).toHaveBeenCalledWith(example.files, "Servo sweep");
    expect(replaceLibraries).toHaveBeenCalledWith([{ name: "Servo", version: "1.2.2" }]);
    expect(dismiss).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Example loaded" }));
  });

  it("keeps the sketch when it changed while the example loaded", async () => {
    const { open, loadExample, replaceLibraries, toast } = setup({ unchanged: false });
    await open("servo/sweep");
    expect(loadExample).not.toHaveBeenCalled();
    expect(replaceLibraries).not.toHaveBeenCalled();
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Example not loaded" }));
  });

  it.each([
    ["the server does not have it", { ok: false }],
    ["it has no files", { body: { ...example, files: [] } }],
    ["its libraries are invalid", { body: { ...example, libraries: "Servo" } }],
    ["the request fails", { fails: true }],
  ])("keeps the sketch and reports an error when %s", async (_case, options) => {
    const { open, loadExample, toast, dismiss } = setup(options);
    await open("servo/sweep");
    expect(loadExample).not.toHaveBeenCalled();
    expect(dismiss).toHaveBeenCalledOnce();
    expect(toast).toHaveBeenLastCalledWith(expect.objectContaining({ title: "Example could not be loaded", variant: "destructive" }));
  });

  it("names the example by its id when it has no title", async () => {
    const { open, loadExample } = setup({ body: { files: example.files } });
    await open("blink");
    expect(loadExample).toHaveBeenCalledWith(example.files, "blink");
  });
});
