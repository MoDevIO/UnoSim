import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ReplaceFolderDialog } from "@/components/features/replace-folder-dialog";

const prompt = { folder: "Blink", names: ["Blink.ino", "pins.h"] };

describe("ReplaceFolderDialog", () => {
  it("names the folder and the files", () => {
    render(<ReplaceFolderDialog prompt={prompt} onAnswer={vi.fn()} />);
    expect(screen.getByText('Replace files in "Blink"?')).toBeTruthy();
    expect(screen.getByText(/already contains Blink\.ino, pins\.h\./)).toBeTruthy();
  });

  it("is closed without a prompt", () => {
    render(<ReplaceFolderDialog prompt={undefined} onAnswer={vi.fn()} />);
    expect(screen.queryByText(/Replace files/)).toBeNull();
  });

  it("answers yes on Replace", () => {
    const onAnswer = vi.fn();
    render(<ReplaceFolderDialog prompt={prompt} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    expect(onAnswer.mock.calls[0]).toEqual([true]);
  });

  it("answers no on Cancel", () => {
    const onAnswer = vi.fn();
    render(<ReplaceFolderDialog prompt={prompt} onAnswer={onAnswer} />);
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onAnswer.mock.calls[0]).toEqual([false]);
  });

  it("answers no on Escape", () => {
    const onAnswer = vi.fn();
    render(<ReplaceFolderDialog prompt={prompt} onAnswer={onAnswer} />);
    fireEvent.keyDown(screen.getByRole("alertdialog"), { key: "Escape" });
    expect(onAnswer.mock.calls[0]).toEqual([false]);
  });
});
