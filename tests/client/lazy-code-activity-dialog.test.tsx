import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { LazyCodeActivityDialog } from "@/components/features/lazy-code-activity-dialog";

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));
afterEach(() => {
  cleanup();
  toast.mockReset();
});

const props = { open: true, sketch: { code: "x" } };
const Working = () => <div data-testid="loaded-dialog" />;

it("shows a message and closes when the dialog cannot be loaded, and loads it again the next time", async () => {
  const onOpenChange = vi.fn();
  const failing = vi.fn().mockRejectedValue(new Error("chunk"));
  vi.spyOn(console, "error").mockImplementation(() => {});
  const first = render(<LazyCodeActivityDialog {...props} onOpenChange={onOpenChange} load={failing} />);
  await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  expect(toast).toHaveBeenCalledWith(expect.objectContaining({ title: "The activity diagram could not be loaded. Try again.", variant: "destructive" }));
  first.unmount();

  const working = vi.fn().mockResolvedValue({ default: Working });
  render(<LazyCodeActivityDialog {...props} onOpenChange={onOpenChange} load={working as never} />);
  expect(await screen.findByTestId("loaded-dialog")).toBeInTheDocument();
  expect(working).toHaveBeenCalledTimes(1);
  expect(toast).toHaveBeenCalledTimes(1);
});
