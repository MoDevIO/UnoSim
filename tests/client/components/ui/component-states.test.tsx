// State contract of the shared UI components (ADR 0011, rule 7): every component styles its own
// states, keyed to the attributes it or its library actually sets. Call sites pass layout only.
import { createRef } from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Button } from "@/components/ui/button";
import { ToolbarIconButton } from "@/components/ui/toolbar-icon-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { AppTab, AppTabClose, AppTabMain } from "@/components/ui/app-tab";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { ColorInput } from "@/components/ui/color-input";
import { RowButton } from "@/components/ui/row-button";
import { SegmentButton } from "@/components/ui/segment-button";
import { DisclosureSummary } from "@/components/ui/disclosure";
import { HoverHint } from "@/components/ui/hover-hint";
import { ListItemButton } from "@/components/ui/list-item";
import { LinkButton } from "@/components/ui/link-button";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";

describe("Button variants own their selected and focus states", () => {
  it("navToggle marks the selected entry through aria-pressed", () => {
    render(<Button variant="navToggle" size="icon" aria-label="Serial Output" aria-pressed />);
    const button = screen.getByRole("button", { name: "Serial Output" });
    expect(button).toHaveAttribute("aria-pressed", "true");
    expect(button).toHaveClass("rounded-full", "text-muted-foreground", "aria-pressed:bg-primary", "aria-pressed:text-primary-foreground");
  });

  it("swatch rings the chosen preset through aria-pressed", () => {
    render(<Button variant="swatch" size="swatch" aria-label="preset red" aria-pressed={false} />);
    const button = screen.getByRole("button", { name: "preset red" });
    expect(button).toHaveClass("h-6", "w-6", "aria-pressed:ring-2", "aria-pressed:ring-ring");
    expect(button).not.toHaveClass("ring-2");
  });

  it("menuRow leaves the keyboard selection to its list and drops the focus ring", () => {
    render(<Button variant="menuRow">Blink</Button>);
    const button = screen.getByRole("button", { name: "Blink" });
    expect(button).toHaveClass("w-full", "justify-start", "text-left", "focus-visible:ring-0");
    expect(button).not.toHaveClass("focus-visible:ring-2");
  });

  it("iconLg draws a larger icon in the icon footprint", () => {
    render(<Button variant="ghost" size="iconLg" aria-label="Help" />);
    expect(screen.getByRole("button", { name: "Help" })).toHaveClass("w-[var(--ui-button-height)]", "[&_svg]:size-5");
  });
});

describe("ToolbarIconButton", () => {
  it("shows the info status in the cyan info token", () => {
    render(<ToolbarIconButton icon={<span />} label="Autoscroll on" status="info" />);
    expect(screen.getByRole("button", { name: "Autoscroll on" })).toHaveClass("text-accent-cyan");
  });

  it("passes its ref on, so it can serve as a menu trigger", () => {
    const ref = createRef<HTMLButtonElement>();
    render(<ToolbarIconButton ref={ref} icon={<span />} label="More actions" />);
    expect(ref.current).toBe(screen.getByRole("button", { name: "More actions" }));
  });
});

describe("Tabs", () => {
  function renderTabs() {
    render(
      <Tabs defaultValue="a">
        <TabsList>
          <TabsTrigger value="a">Alpha</TabsTrigger>
          <TabsTrigger value="b">Beta</TabsTrigger>
          <TabsTrigger value="c" status="error">Gamma</TabsTrigger>
        </TabsList>
        <TabsContent value="a" forceMount>Alpha panel</TabsContent>
        <TabsContent value="b" forceMount>Beta panel</TabsContent>
      </Tabs>,
    );
  }

  it("mutes inactive triggers unless a status colors them", () => {
    renderTabs();
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveClass("data-[state=inactive]:text-muted-foreground");
    const gamma = screen.getByRole("tab", { name: "Gamma" });
    expect(gamma).toHaveClass("text-status-error");
    expect(gamma).not.toHaveClass("data-[state=inactive]:text-muted-foreground");
  });

  it("hides inactive content that stays mounted", () => {
    renderTabs();
    const beta = screen.getByText("Beta panel");
    expect(beta).toHaveAttribute("data-state", "inactive");
    expect(beta).toHaveClass("data-[state=inactive]:hidden");
  });
});

describe("AppTab", () => {
  it("mutes an inactive editor tab and reveals the close action on hover or when active", () => {
    render(
      <AppTab active={false} data-testid="tab">
        <AppTabMain>sketch.ino</AppTabMain>
        <AppTabClose title="Close file" />
      </AppTab>,
    );
    expect(screen.getByTestId("tab")).toHaveAttribute("data-active", "false");
    expect(screen.getByTestId("tab")).toHaveClass("group", "data-[active=false]:text-muted-foreground");
    expect(screen.getByRole("button", { name: "Close file" })).toHaveClass(
      "opacity-0",
      "group-hover:opacity-100",
      "group-data-[active=true]:opacity-100",
      "focus-visible:opacity-100",
    );
  });
});

describe("text fields show keyboard focus", () => {
  it("Input and Textarea draw the ring token on focus-visible", () => {
    render(
      <>
        <Input aria-label="API key" />
        <Textarea aria-label="Answer" />
      </>,
    );
    for (const field of [screen.getByLabelText("API key"), screen.getByLabelText("Answer")]) {
      expect(field).toHaveClass("focus-visible:ring-1", "focus-visible:ring-ring", "border-input");
      expect(field).not.toHaveClass("focus-visible:ring-0");
    }
  });
});

describe("Select", () => {
  it("renders a native combobox with the default look, states and a forwarded ref", () => {
    const ref = createRef<HTMLSelectElement>();
    render(<Select ref={ref} aria-label="Engine" className="mt-1 w-full"><option>One</option></Select>);
    const select = screen.getByRole("combobox", { name: "Engine" });
    expect(ref.current).toBe(select);
    expect(select.tagName).toBe("SELECT");
    expect(select).toHaveClass("h-[var(--ui-button-height)]", "rounded-md", "px-3", "text-ui-sm", "border-input", "bg-background");
    expect(select).toHaveClass("focus-visible:ring-1", "focus-visible:ring-ring", "disabled:opacity-50", "disabled:cursor-not-allowed");
    expect(select).toHaveClass("mt-1", "w-full");
  });

  it("size sm is the compact filter look and does not leak the size attribute", () => {
    render(<Select size="sm" aria-label="Filter"><option>All</option></Select>);
    const select = screen.getByRole("combobox", { name: "Filter" });
    expect(select).toHaveClass("rounded", "px-2", "py-1", "text-ui-xs");
    expect(select).not.toHaveClass("h-[var(--ui-button-height)]");
    expect(select).not.toHaveAttribute("size");
  });

  it("can be disabled", () => {
    render(<Select aria-label="Locked" disabled><option>x</option></Select>);
    expect(screen.getByRole("combobox", { name: "Locked" })).toBeDisabled();
  });
});

describe("native control wrappers", () => {
  it("Slider is a range input with focus ring, disabled state and forwarded ref", () => {
    const ref = createRef<HTMLInputElement>();
    render(<Slider ref={ref} aria-label="Duration" className="flex-1" min={0} max={10} />);
    const slider = screen.getByRole("slider", { name: "Duration" });
    expect(ref.current).toBe(slider);
    expect(slider).toHaveAttribute("type", "range");
    expect(slider).toHaveClass("focus-visible:ring-2", "focus-visible:ring-ring", "disabled:opacity-50", "flex-1");
  });

  it("ColorInput is a visually hidden color picker", () => {
    const { container } = render(<ColorInput aria-label="Pin color" defaultValue="#ff0000" />);
    const input = container.querySelector("input")!;
    expect(input).toHaveAttribute("type", "color");
    expect(input).toHaveClass("sr-only");
  });

  it("RowButton is a full-width button that shows keyboard focus", () => {
    render(<RowButton>Message</RowButton>);
    const row = screen.getByRole("button", { name: "Message" });
    expect(row).toHaveAttribute("type", "button");
    expect(row).toHaveClass("w-full", "text-left", "parser-message-btn", "focus-visible:ring-2", "focus-visible:ring-ring");
  });

  it("SegmentButton exposes selected as aria-selected and styles it", () => {
    render(<><SegmentButton selected>A</SegmentButton><SegmentButton selected={false}>B</SegmentButton></>);
    const on = screen.getByRole("tab", { name: "A" });
    const off = screen.getByRole("tab", { name: "B" });
    expect(on).toHaveAttribute("aria-selected", "true");
    expect(on).toHaveClass("bg-muted", "text-foreground");
    expect(off).toHaveAttribute("aria-selected", "false");
    expect(off).toHaveClass("text-muted-foreground", "hover:text-foreground");
    expect(off).toHaveClass("focus-visible:ring-ring");
  });

  it("Button pauseEnd is the square-left pause segment with its own hover and inset focus ring", () => {
    render(<Button variant="pauseEnd" size="fill">Pause</Button>);
    const button = screen.getByRole("button", { name: "Pause" });
    expect(button).toHaveClass("rounded-l-none", "border-l", "border-pause-border/50", "bg-pause/90", "hover:bg-pause", "focus-visible:ring-inset", "h-auto", "px-2");
  });
});

describe("Input density", () => {
  it("compact matches the Select sm look; default is unchanged", () => {
    render(<><Input density="compact" aria-label="Search" /><Input aria-label="Plain" /></>);
    const compact = screen.getByLabelText("Search");
    expect(compact).toHaveClass("rounded", "px-2", "py-1", "text-ui-xs", "border-input", "focus-visible:ring-ring");
    expect(compact).not.toHaveClass("h-[var(--ui-button-height)]");
    expect(compact).not.toHaveAttribute("density");
    expect(screen.getByLabelText("Plain")).toHaveClass("h-[var(--ui-button-height)]", "rounded-md", "px-3");
  });
});

describe("small shared controls", () => {
  it("DisclosureSummary is focusable with a visible ring", () => {
    render(
      <details>
        <DisclosureSummary>Details</DisclosureSummary>
      </details>,
    );
    expect(screen.getByText("Details")).toHaveClass("cursor-pointer", "focus-visible:ring-2", "focus-visible:ring-ring");
  });

  it("HoverHint is a visual label only", () => {
    render(<HoverHint>Help</HoverHint>);
    const hint = screen.getByText("Help");
    expect(hint).toHaveAttribute("aria-hidden", "true");
    expect(hint).toHaveClass("hidden", "group-hover:block", "group-has-focus-visible:block");
  });

  it("ListItemButton exposes the selection as aria-pressed and styles it from there", () => {
    render(<ListItemButton selected>AUnit</ListItemButton>);
    const item = screen.getByRole("button", { name: "AUnit" });
    expect(item).toHaveAttribute("aria-pressed", "true");
    expect(item).toHaveClass("aria-pressed:bg-muted", "hover:bg-muted/60");
  });

  it("LinkButton reads as a link in the cyan info token", () => {
    render(<LinkButton>Show all pins</LinkButton>);
    const link = screen.getByRole("button", { name: "Show all pins" });
    expect(link).toHaveAttribute("type", "button");
    expect(link).toHaveClass("text-accent-cyan", "underline", "hover:text-foreground");
  });
});

// react-resizable-panels 4 measures each group with a ResizeObserver, which jsdom lacks.
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

describe("ResizableHandle", () => {
  it("highlights on the separator states the library sets (hover, active)", () => {
    render(
      <ResizablePanelGroup direction="horizontal">
        <ResizablePanel defaultSize={50}>A</ResizablePanel>
        <ResizableHandle data-testid="handle" />
        <ResizablePanel defaultSize={50}>B</ResizablePanel>
      </ResizablePanelGroup>,
    );
    const handle = screen.getByTestId("handle");
    expect(handle).toHaveClass("data-[separator=hover]:after:bg-primary", "data-[separator=active]:after:bg-primary", "after:z-10");
    expect(handle.className).not.toMatch(/data-\[state=dragging\]/);
  });
});
