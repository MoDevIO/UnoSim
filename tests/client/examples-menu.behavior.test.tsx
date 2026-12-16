import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ExamplesMenu } from "../../client/src/components/features/examples-menu";
import { getServerCapabilities } from "@/lib/server-capabilities";
import { setActiveBoard } from "@/lib/active-board";
import { resetRuntimeConfigCache } from "@/lib/runtime/runtime-config";

vi.mock("@/components/ui/dropdown-menu", async () => {
  const React = await import("react");
  const Context = React.createContext<{
    open: boolean;
    setOpen: (value: boolean) => void;
  }>({ open: false, setOpen: () => undefined });
  return {
    DropdownMenu: ({ open, onOpenChange, children }: any) => (
      <Context.Provider value={{ open, setOpen: onOpenChange }}>
        {children}
      </Context.Provider>
    ),
    DropdownMenuTrigger: ({ children }: any) => {
      const { open, setOpen } = React.useContext(Context);
      return React.cloneElement(children, { onClick: () => setOpen(!open) });
    },
    DropdownMenuContent: ({ children, ...props }: any) => {
      const { open } = React.useContext(Context);
      return open ? <div {...props}>{children}</div> : null;
    },
  };
});

// Route-aware fixtures preserve the original catalog/detail assertions with two independent requests.
function exampleResponses(catalog: Response, detail?: Response) {
  return async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/builtin/catalog")) {
      const payload = await catalog.json();
      return { ok: true, json: async () => ({ ...payload, source: { selection: "default", mode: "builtin", repository: null, ref: null, revision: null, status: "builtin", stale: false }, examples: payload.examples.filter((example: { source: string }) => example.source === "builtin") }) } as Response;
    }
    if (url === "/api/examples" || url.startsWith("/api/examples?")) return catalog;
    if (detail) return detail;
    throw new Error("Unexpected example detail request");
  };
}

const toast = vi.fn();
vi.mock("@/hooks/use-toast", () => ({ useToast: () => ({ toast }) }));

afterEach(() => {
  vi.restoreAllMocks();
  toast.mockClear();
});

describe("ExamplesMenu behavior", () => {
  it("loads, groups, expands, and selects examples", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(exampleResponses({
        ok: true,
        json: async () => ({
          schemaVersion: 1,
          source: {
            selection: "default",
            mode: "builtin",
            repository: null,
            ref: null,
            revision: null,
            status: "builtin",
            stale: false,
          },
          examples: [
            {
              id: "blink",
              title: "Blink example",
              category: "Built-in",
              source: "builtin",
              files: [{ name: "01-blink.ino", path: "01-blink.ino" }],
            },
            {
              id: "io",
              title: "io.h",
              category: "Other",
              source: "builtin",
              files: [{ name: "io.h", path: "io.h" }],
            },
          ],
        }),
      } as Response, {
        ok: true,
        json: async () => ({
          files: [{ name: "01-blink.ino", content: "blink code" }],
        }),
      } as Response));
    const onLoadExample = vi.fn();

    render(<ExamplesMenu onLoadExample={onLoadExample} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    await waitFor(() =>
      expect(screen.getByText("Load Example")).toBeInTheDocument(),
    );
    const menuContent =
      screen.getByText("Load Example").parentElement?.parentElement;
    expect(menuContent).toHaveClass(
      "w-72",
      "max-w-[calc(100vw-1rem)]",
      "overflow-y-auto",
    );
    expect(menuContent).not.toHaveClass("max-h-96", "overflow-y-scroll");
    // The declared value: jsdom 31 resolves var() in computed styles, and Radix only sets the variable
    // while positioning the menu in a browser.
    expect(menuContent?.style.maxHeight).toBe(
      "calc(var(--radix-dropdown-menu-content-available-height) - 10px)",
    );
    expect(screen.getByText("Load Example")).toHaveClass("ui-type-menu-title");
    fireEvent.click(screen.getByRole("button", { name: "Built-in" }));
    expect(
      screen.getByRole("button", { name: "Built-in" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Other" }),
    ).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /01-blink\.ino/ })).toHaveClass(
      "ui-type-menu-item",
    );
    fireEvent.click(screen.getByRole("button", { name: /01-blink\.ino/ }));

    await waitFor(() =>
      expect(onLoadExample).toHaveBeenCalledWith(
        [{ name: "01-blink.ino", content: "blink code" }],
        "01-blink.ino",
      ),
    );
    expect(toast).toHaveBeenCalledWith(
      expect.objectContaining({ title: "Example Loaded" }),
    );
  });

  it("shows an empty state when the backend is unreachable", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    render(<ExamplesMenu onLoadExample={vi.fn()} capabilities={getServerCapabilities(false)} />);
    expect(screen.getByRole("button", { name: "Examples" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Examples" })).toHaveAttribute(
      "title",
      "Server connection required",
    );
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    expect(fetchMock).not.toHaveBeenCalled();
    expect(screen.queryByText("Load Example")).not.toBeInTheDocument();
  });

  it("restores the examples menu after reconnect without fetching until opened", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
      ok: true,
      json: async () => ({ schemaVersion: 1, source: { selection: "default", mode: "builtin", repository: null, ref: null, revision: null, status: "builtin", stale: false }, examples: [] }),
    } as Response);
    const onLoadExample = vi.fn();
    const { rerender } = render(
      <ExamplesMenu onLoadExample={onLoadExample} capabilities={getServerCapabilities(false)} />,
    );

    rerender(<ExamplesMenu onLoadExample={onLoadExample} capabilities={getServerCapabilities(true)} />);
    expect(screen.getByRole("button", { name: "Examples" })).toBeEnabled();
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
  });

  it("keeps built-in filenames aligned in compact non-wrapping rows", async () => {
    const names = [
      "01-blink.ino",
      "02-button.ino",
      "03-dimmer.ino",
      "04-serial-chat.ino",
      "05-plotter-waves.ino",
      "06-terminal-dashboard.ino",
      "07-data-types.ino",
      "08-speed-test.ino",
      "09-interrupt-counter.ino",
      "10-timer-blink.ino",
      "11-eeprom-boot-counter.ino",
      "12-stack-overflow.ino",
      "13-traffic-light.ino",
      "14-vector-star.ino",
      "15-meteor-dodge.ino",
    ];
    vi.spyOn(globalThis, "fetch").mockImplementation(exampleResponses({
      ok: true,
      json: async () => ({
        schemaVersion: 1,
        source: {
          selection: "default",
          mode: "builtin",
          repository: null,
          ref: null,
          revision: null,
          status: "builtin",
          stale: false,
        },
        examples: names.map((name) => ({
          id: name,
          title: name.replace(".ino", ""),
          category: "Built-in",
          source: "builtin",
          files: [{ name, path: name }],
        })),
      }),
    } as Response));

    render(<ExamplesMenu onLoadExample={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Built-in" }),
      ).toBeInTheDocument(),
    );
    fireEvent.click(screen.getByRole("button", { name: "Built-in" }));

    const items = screen.getAllByRole("button", { name: /\.ino/ });
    expect(items).toHaveLength(names.length);
    expect(items.map((item) => item.className)).toEqual(
      Array(names.length).fill(items[0]?.className),
    );
    names.forEach((name) => {
      expect(screen.getByText(name)).toBeInTheDocument();
    });
    items.forEach((item) => {
      expect(item.querySelector("span:last-child")).toHaveClass(
        "truncate",
        "whitespace-nowrap",
      );
    });
  });

  it("keeps failed catalog requests visible with a retry action", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      new Response("", { status: 500 }),
    );
    render(<ExamplesMenu onLoadExample={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() =>
      expect(screen.getByText(/Built-in examples are currently unavailable/)).toBeInTheDocument(),
    );
  });

  it("toggles with the platform shortcut and closes after loading an example", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(exampleResponses({
        ok: true,
        json: async () => ({
          schemaVersion: 1,
          source: {
            selection: "default",
            mode: "builtin",
            repository: null,
            ref: null,
            revision: null,
            status: "builtin",
            stale: false,
          },
          examples: [
            {
              id: "blink",
              title: "blink.ino",
              category: "Other",
              source: "builtin",
              files: [{ name: "blink.ino", path: "blink.ino" }],
            },
          ],
        }),
      } as Response, {
        ok: true,
        json: async () => ({
          files: [{ name: "blink.ino", content: "blink" }],
        }),
      } as Response));
    const onLoadExample = vi.fn();
    render(<ExamplesMenu onLoadExample={onLoadExample} />);
    fireEvent.keyDown(document, { code: "KeyE", ctrlKey: true });
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Load Example")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Built-in" }));
    fireEvent.click(screen.getByRole("button", { name: /blink\.ino/i }));
    await waitFor(() =>
      expect(onLoadExample).toHaveBeenCalledWith(
        [{ name: "blink.ino", content: "blink" }],
        "blink.ino",
      ),
    );
    await waitFor(() =>
      expect(screen.queryByText("Load Example")).not.toBeInTheDocument(),
    );
  });

  it("separates built-in and external examples even when categories have the same name", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(exampleResponses({
      ok: true,
      json: async () => ({
        schemaVersion: 1,
        source: {
          selection: "default",
          mode: "builtin",
          repository: null,
          ref: null,
          revision: null,
          status: "builtin",
          stale: false,
        },
        examples: [
          {
            id: "builtin-blink",
            title: "Built-in Blink",
            category: "01-basic",
            source: "builtin",
            files: [{ name: "blink.ino", path: "blink.ino" }],
          },
          {
            id: "external-blink",
            title: "External Blink",
            category: "01-basic",
            source: "external",
            files: [{ name: "blink.ino", path: "blink.ino" }],
          },
        ],
      }),
    } as Response));

    render(<ExamplesMenu onLoadExample={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() =>
      expect(
        screen.getByRole("button", { name: "Built-in" }),
      ).toBeInTheDocument(),
    );

    expect(
      screen.getByRole("button", { name: "Built-in" }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "External" }),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("button", { name: "01-basic" })).toHaveLength(
      0,
    );

    fireEvent.click(screen.getByRole("button", { name: "Built-in" }));
    expect(
      screen.getByRole("button", { name: /blink\.ino/ }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "basic" }),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("External Blink")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Built-in" }));
    fireEvent.click(screen.getByRole("button", { name: "External" }));
    fireEvent.click(screen.getByRole("button", { name: "basic" }));
    expect(screen.getByText("External Blink")).toBeInTheDocument();
    expect(screen.queryByText("Built-in Blink")).not.toBeInTheDocument();
  });

  it("loads an external multi-file example through the existing detail endpoint", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch");
    fetchMock.mockImplementation(exampleResponses({
        ok: true,
        json: async () => ({
          schemaVersion: 1,
          source: {
            selection: "default",
            mode: "repository-ref",
            repository: "owner/repo",
            ref: "main",
            revision: "a".repeat(40),
            status: "remote",
            stale: false,
          },
          examples: [
            {
              id: "motor-control",
              title: "Motor Control",
              category: "Motors",
              source: "external",
              files: [
                {
                  name: "motor-control.ino",
                  path: "motors/motor-control/motor-control.ino",
                },
                { name: "motor.h", path: "motors/motor-control/motor.h" },
              ],
            },
          ],
        }),
      } as Response, {
        ok: true,
        json: async () => ({
          files: [
            { name: "motor-control.ino", content: "setup();" },
            { name: "motor.h", content: "void setup();" },
          ],
        }),
      } as Response));
    const onLoadExample = vi.fn();

    render(<ExamplesMenu onLoadExample={onLoadExample} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByRole("button", { name: "External" }));
    fireEvent.click(screen.getByRole("button", { name: "Motors" }));
    fireEvent.click(screen.getByRole("button", { name: /Motor Control/ }));

    await waitFor(() =>
      expect(onLoadExample).toHaveBeenCalledWith(
        [
          { name: "motor-control.ino", content: "setup();" },
          { name: "motor.h", content: "void setup();" },
        ],
        "Motor Control",
      ),
    );
    expect(fetchMock).toHaveBeenLastCalledWith(
      `/api/examples/motor-control?repository=owner%2Frepo&revision=${"a".repeat(40)}`,
    );
  });
});

describe("ExamplesMenu example for another board (plan P4.6)", () => {
  const catalog = {
    schemaVersion: 1,
    source: { selection: "default", mode: "builtin", repository: null, ref: null, revision: null, status: "builtin", stale: false },
    examples: [{ id: "nano-adc", title: "nano-adc.ino", category: "Built-in", source: "builtin", board: "nano", files: [{ name: "nano-adc.ino", path: "nano-adc.ino" }] }],
  };
  const config = (nanoStatus: "preview" | "planned") => ({
    boards: [
      { id: "uno", displayName: "Arduino UNO", status: "available", runtimes: ["browser"] },
      { id: "nano", displayName: "Arduino Nano", status: nanoStatus, runtimes: ["browser"] },
    ],
    defaultBoard: "uno",
    runtime: { backends: ["browser"], default: "browser" },
  });

  async function openAndClickNanoExample(nanoStatus: "preview" | "planned") {
    resetRuntimeConfigCache();
    setActiveBoard("uno");
    const detail = { files: [{ name: "nano-adc.ino", content: "nano code" }] };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      let body: unknown = catalog;
      if (url.includes("/api/config")) body = config(nanoStatus);
      else if (url.includes("/api/examples/nano-adc")) body = detail;
      return { ok: true, json: async () => body } as Response;
    });
    const onLoadExample = vi.fn();
    render(<ExamplesMenu onLoadExample={onLoadExample} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    fireEvent.click(await screen.findByRole("button", { name: "Built-in" }));
    fireEvent.click(await screen.findByRole("button", { name: /nano-adc\.ino/ }));
    return onLoadExample;
  }

  afterEach(() => {
    setActiveBoard("uno");
    globalThis.localStorage.removeItem("unoSelectedBoard");
  });

  it("asks before loading and loads after 'Load anyway', keeping the board", async () => {
    const onLoadExample = await openAndClickNanoExample("preview");

    expect(await screen.findByText("Example for Arduino Nano")).toBeInTheDocument();
    expect(screen.getByText(/the selected board is Arduino UNO/)).toBeInTheDocument();
    expect(onLoadExample).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Load anyway" }));

    await waitFor(() => expect(onLoadExample).toHaveBeenCalledWith([{ name: "nano-adc.ino", content: "nano code" }], "nano-adc.ino"));
    expect(globalThis.localStorage.getItem("unoSelectedBoard")).toBeNull();
  });

  it("switches the board and loads when asked to", async () => {
    const onLoadExample = await openAndClickNanoExample("preview");

    fireEvent.click(await screen.findByRole("button", { name: "Switch to Arduino Nano" }));

    await waitFor(() => expect(onLoadExample).toHaveBeenCalledOnce());
    expect(globalThis.localStorage.getItem("unoSelectedBoard")).toBe("nano");
  });

  it("loads nothing on Cancel", async () => {
    const onLoadExample = await openAndClickNanoExample("preview");

    fireEvent.click(await screen.findByRole("button", { name: "Cancel" }));

    await waitFor(() => expect(screen.queryByText("Example for Arduino Nano")).not.toBeInTheDocument());
    expect(onLoadExample).not.toHaveBeenCalled();
  });

  it("offers no switch to a board that is only planned", async () => {
    await openAndClickNanoExample("planned");

    expect(await screen.findByText(/is not available in this installation yet/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Switch to/ })).toBeNull();
  });

  it("loads at once when the example's board is the selected one", async () => {
    resetRuntimeConfigCache();
    setActiveBoard("nano");
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const body = String(input).includes("/api/examples/nano-adc") ? { files: [{ name: "nano-adc.ino", content: "x" }] } : catalog;
      return { ok: true, json: async () => body } as Response;
    });
    const onLoadExample = vi.fn();
    render(<ExamplesMenu onLoadExample={onLoadExample} />);
    fireEvent.click(screen.getByRole("button", { name: "Examples" }));
    fireEvent.click(await screen.findByRole("button", { name: "Built-in" }));
    fireEvent.click(await screen.findByRole("button", { name: /nano-adc\.ino/ }));

    await waitFor(() => expect(onLoadExample).toHaveBeenCalledOnce());
    expect(screen.queryByText("Example for Arduino Nano")).toBeNull();
  });
});
