import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import { useSvgObjectUrl } from "@/hooks/use-svg-object-url";

let counter = 0;
const create = vi.fn(() => `blob:svg-${++counter}`);
const revoke = vi.fn();
beforeEach(() => {
  counter = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(create);
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(revoke);
});
afterEach(() => {
  vi.restoreAllMocks();
  create.mockClear();
  revoke.mockClear();
});

it("makes no URL without an SVG", () => {
  const { result } = renderHook(() => useSvgObjectUrl(undefined));
  expect(result.current).toBeUndefined();
  expect(create).not.toHaveBeenCalled();
});

it("makes one URL per SVG and revokes it when the SVG changes and on unmount", () => {
  const { result, rerender, unmount } = renderHook(({ svg }) => useSvgObjectUrl(svg), { initialProps: { svg: "<svg/>" as string | undefined } });
  expect(result.current).toBe("blob:svg-1");
  rerender({ svg: "<svg/>" });
  expect(create).toHaveBeenCalledTimes(1);
  rerender({ svg: "<svg a/>" });
  expect(revoke).toHaveBeenCalledWith("blob:svg-1");
  expect(result.current).toBe("blob:svg-2");
  rerender({ svg: undefined });
  expect(revoke).toHaveBeenCalledWith("blob:svg-2");
  expect(result.current).toBeUndefined();
  rerender({ svg: "<svg b/>" });
  unmount();
  expect(revoke).toHaveBeenLastCalledWith("blob:svg-3");
});
