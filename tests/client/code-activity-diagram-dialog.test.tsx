import { useState } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, fireEvent } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { CodeActivityDiagramDialog } from "@/components/features/code-activity-diagram-dialog";
import { fetchCodeActivityDiagram, type CodeActivityResult } from "@/lib/code-activity-api";
import { downloadBlob } from "@/lib/sketch-zip";
import type { TutorSketch } from "@/hooks/use-tutor";

vi.mock("@/lib/code-activity-api", () => ({
  fetchCodeActivityDiagram: vi.fn(),
  describeCodeActivityProblem: vi.fn(),
}));
vi.mock("@/lib/sketch-zip", () => ({ downloadBlob: vi.fn() }));

const fetchMock = vi.mocked(fetchCodeActivityDiagram);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="500" viewBox="0 0 300 500"></svg>';
const image = { svg, width: 300, height: 500, bytes: svg.length, rendererRevision: "test" };
const targets = [
  { target: { kind: "sketch" as const }, label: "setup() / loop()" },
  { target: { kind: "function" as const, file: "sketch.ino", line: 5, name: "blinkTwice" }, label: "blinkTwice()" },
];
const diagram = (): CodeActivityResult => ({ kind: "diagram", image, targets });

beforeEach(() => {
  vi.spyOn(URL, "createObjectURL").mockReturnValue("blob:activity");
  vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  fetchMock.mockReset();
  vi.mocked(downloadBlob).mockReset();
});

function Host({ sketch }: { readonly sketch: TutorSketch }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Open diagram</button>
      <CodeActivityDiagramDialog open={open} onOpenChange={setOpen} sketch={sketch} />
    </>
  );
}
async function openDialog(sketch: TutorSketch = { code: "void setup() {}" }) {
  const view = render(<Host sketch={sketch} />);
  await userEvent.click(screen.getByRole("button", { name: "Open diagram" }));
  return view;
}

it("asks once for the sketch when opened and shows that it is drawing", async () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  await openDialog();
  expect(fetchMock).toHaveBeenCalledTimes(1);
  expect(fetchMock.mock.calls[0][1]).toEqual({ kind: "sketch" });
  expect(screen.getByRole("status")).toHaveTextContent("Drawing diagram…");
});

it("shows the diagram at its natural size in a scrollable, focusable area", async () => {
  fetchMock.mockResolvedValue(diagram());
  await openDialog();
  const img = await screen.findByRole("img", { name: "Activity diagram of setup() and loop()" });
  expect(img).toHaveAttribute("width", "300");
  expect(img).toHaveAttribute("height", "500");
  expect(img).toHaveAttribute("src", "blob:activity");
  const area = screen.getByRole("region", { name: "Diagram, scrollable" });
  expect(area).toHaveAttribute("tabindex", "0");
});

it("lists every target and draws the chosen function", async () => {
  fetchMock.mockResolvedValue(diagram());
  await openDialog();
  await screen.findByRole("img");
  const select = screen.getByRole("combobox", { name: "Diagram target" });
  expect(Array.from((select as HTMLSelectElement).options).map((option) => option.textContent)).toEqual(["setup() / loop()", "blinkTwice()"]);
  await userEvent.selectOptions(select, "blinkTwice()");
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock.mock.calls[1][1]).toEqual({ kind: "function", file: "sketch.ino", line: 5, name: "blinkTwice" });
  expect(await screen.findByRole("img", { name: "Activity diagram of blinkTwice()" })).toBeInTheDocument();
});

it("shows the message of unsupported code and cannot save", async () => {
  fetchMock.mockResolvedValue({ kind: "unsupported", message: "line 9: switch cannot be shown in an activity diagram yet.", targets });
  await openDialog();
  expect(await screen.findByText("line 9: switch cannot be shown in an activity diagram yet.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save SVG" })).toBeDisabled();
});

it("draws again after an error", async () => {
  fetchMock.mockResolvedValueOnce({ kind: "error", message: "The server could not be reached." }).mockResolvedValue(diagram());
  await openDialog();
  await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByRole("img");
  expect(fetchMock).toHaveBeenCalledTimes(2);
});

it.each([
  [{ kind: "sketch" as const }, undefined, "sketch-activity.svg"],
  [targets[1].target, "blinkTwice()", "sketch-blinkTwice-activity.svg"],
])("saves the SVG as %#", async (_target, option, fileName) => {
  fetchMock.mockResolvedValue(diagram());
  await openDialog({ code: "x", entryFile: "sketch.ino" });
  await screen.findByRole("img");
  if (option) {
    await userEvent.selectOptions(screen.getByRole("combobox", { name: "Diagram target" }), option);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await screen.findByRole("img");
  }
  await userEvent.click(screen.getByRole("button", { name: "Save SVG" }));
  const [blob, name] = vi.mocked(downloadBlob).mock.calls[0];
  expect(blob.type).toBe("image/svg+xml");
  expect(name).toBe(fileName);
});

it("redraws with the current editor content", async () => {
  fetchMock.mockResolvedValue(diagram());
  const view = await openDialog({ code: "old" });
  await screen.findByRole("img");
  view.rerender(<Host sketch={{ code: "new" }} />);
  await userEvent.click(screen.getByRole("button", { name: "Redraw" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock.mock.calls[1][0].code).toBe("new");
});

it("cancels the request and returns focus to the opening button when closed", async () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  await openDialog();
  await userEvent.keyboard("{Escape}");
  await waitFor(() => expect(screen.queryByTestId("code-activity-dialog")).toBeNull());
  expect(fetchMock.mock.calls[0][2].aborted).toBe(true);
  await waitFor(() => expect(screen.getByRole("button", { name: "Open diagram" })).toHaveFocus());
});

it("closes with the Close button", async () => {
  fetchMock.mockReturnValue(new Promise(() => {}));
  await openDialog();
  await userEvent.click(screen.getByTestId("button-activity-close"));
  await waitFor(() => expect(screen.queryByTestId("code-activity-dialog")).toBeNull());
});

it("reports an image that the browser cannot show", async () => {
  fetchMock.mockResolvedValue(diagram());
  await openDialog();
  fireEvent.error(await screen.findByRole("img"));
  expect(await screen.findByText("The diagram could not be shown.")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Save SVG" })).toBeDisabled();
});

it("can choose setup() / loop() after the chosen function has disappeared", async () => {
  fetchMock.mockResolvedValueOnce(diagram()).mockResolvedValueOnce({ kind: "unsupported", message: "The selected function no longer exists. Choose another one.", targets: [targets[0]] }).mockResolvedValue(diagram());
  await openDialog();
  await screen.findByRole("img");
  const select = screen.getByRole("combobox", { name: "Diagram target" });
  await userEvent.selectOptions(select, "blinkTwice()");
  expect(await screen.findByText("The selected function no longer exists. Choose another one.")).toBeInTheDocument();
  expect(select).toHaveValue("");
  expect(screen.getByRole("option", { name: "Choose a function" })).toBeDisabled();
  await userEvent.selectOptions(select, "setup() / loop()");
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  expect(fetchMock.mock.calls[2][1]).toEqual({ kind: "sketch" });
});

it("redraws the sketch, not the missing function", async () => {
  fetchMock.mockResolvedValueOnce(diagram()).mockResolvedValueOnce({ kind: "unsupported", message: "gone", targets: [targets[0]] }).mockResolvedValue(diagram());
  await openDialog();
  await screen.findByRole("img");
  await userEvent.selectOptions(screen.getByRole("combobox", { name: "Diagram target" }), "blinkTwice()");
  await screen.findByText("gone");
  await userEvent.click(screen.getByRole("button", { name: "Redraw" }));
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(3));
  expect(fetchMock.mock.calls[2][1]).toEqual({ kind: "sketch" });
});

it("tells two functions of one line apart by their name", async () => {
  const same = [
    targets[0],
    { target: { kind: "function" as const, file: "sketch.ino", line: 1, name: "f" }, label: "f()" },
    { target: { kind: "function" as const, file: "sketch.ino", line: 1, name: "g" }, label: "g()" },
  ];
  fetchMock.mockResolvedValue({ kind: "diagram", image, targets: same });
  await openDialog();
  await screen.findByRole("img");
  const select = screen.getByRole("combobox", { name: "Diagram target" });
  await userEvent.selectOptions(select, "g()");
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  expect(fetchMock.mock.calls[1][1]).toMatchObject({ name: "g" });
  expect(await screen.findByRole("img", { name: "Activity diagram of g()" })).toBeInTheDocument();
  expect(select).toHaveValue("2");
});
