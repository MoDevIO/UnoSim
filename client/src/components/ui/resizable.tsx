import { GripVertical } from "lucide-react";
import * as React from "react";
import * as ResizablePrimitive from "react-resizable-panels";

import { cn } from "@/lib/utils";
import type { ResizablePanelGroupHandle, ResizablePanelHandle } from "@/types/resizable-panel";

/**
 * The resizable layout of the app on react-resizable-panels 4, behind the interface the app was written
 * for: sizes are percentages of the group (the library reads plain numbers as pixels), and a panel's
 * class and style belong to the flex item itself (the library puts them on an inner element), so the
 * layout CSS can hide, overlay or stretch a panel.
 */

/** Percent as the library's size string; the library reads a plain number as pixels. */
const percent = (size: number | undefined) => (size === undefined ? undefined : `${size}%`);

type GroupProps = Omit<
  React.ComponentProps<typeof ResizablePrimitive.Group>,
  "orientation" | "groupRef" | "onLayoutChange" | "onLayoutChanged"
> & {
  readonly direction: "horizontal" | "vertical";
  /**
   * Called after the layout has changed, with the sizes in percent in panel order. A drag reports once, when
   * the pointer is released: a state update on every pointer move re-renders the group and ends the drag.
   */
  readonly onLayout?: (sizesPercent: number[]) => void;
};

const ResizablePanelGroup = React.forwardRef<ResizablePanelGroupHandle, GroupProps>(
  ({ direction, onLayout, ...props }, ref) => {
    const groupRef = React.useRef<ResizablePrimitive.GroupImperativeHandle | null>(null);
    React.useImperativeHandle(ref, () => ({
      getLayout: () => Object.values(groupRef.current?.getLayout() ?? {}),
      setLayout: (sizesPercent) => {
        const group = groupRef.current;
        if (!group) return;
        const ids = Object.keys(group.getLayout());
        group.setLayout(Object.fromEntries(ids.map((id, index) => [id, sizesPercent[index] ?? 0])));
      },
    }), []);
    return (
      <ResizablePrimitive.Group
        groupRef={groupRef}
        orientation={direction}
        onLayoutChanged={onLayout ? (layout) => onLayout(Object.values(layout)) : undefined}
        {...props}
      />
    );
  },
);
ResizablePanelGroup.displayName = "ResizablePanelGroup";

type PanelProps = Omit<
  React.ComponentProps<typeof ResizablePrimitive.Panel>,
  "defaultSize" | "minSize" | "maxSize" | "collapsedSize" | "panelRef" | "elementRef"
> & {
  readonly defaultSize?: number;
  readonly minSize?: number;
  readonly maxSize?: number;
  readonly collapsedSize?: number;
};

/** Applies class and style to the panel's flex item and takes back what it set when they change. */
function useOuterClassAndStyle(element: HTMLDivElement | null, className: string | undefined, style: React.CSSProperties | undefined) {
  React.useLayoutEffect(() => {
    if (!element || !className) return;
    const classes = className.split(/\s+/).filter(Boolean);
    element.classList.add(...classes);
    return () => element.classList.remove(...classes);
  }, [element, className]);
  React.useLayoutEffect(() => {
    if (!element || !style) return;
    const entries = Object.entries(style).filter(([, value]) => value !== undefined && value !== null);
    const cssName = (key: string) => key.replaceAll(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
    for (const [key, value] of entries) element.style.setProperty(cssName(key), String(value));
    return () => {
      for (const [key] of entries) element.style.removeProperty(cssName(key));
    };
  }, [element, style]);
}

const ResizablePanel = React.forwardRef<ResizablePanelHandle, PanelProps>(
  ({ className, style, defaultSize, minSize, maxSize, collapsedSize, children, ...props }, ref) => {
    const panelRef = React.useRef<ResizablePrimitive.PanelImperativeHandle | null>(null);
    const [element, setElement] = React.useState<HTMLDivElement | null>(null);
    useOuterClassAndStyle(element, className, style);
    React.useImperativeHandle(ref, () => ({
      collapse: () => panelRef.current?.collapse(),
      expand: () => panelRef.current?.expand(),
      getSize: () => panelRef.current?.getSize().asPercentage ?? 0,
      isCollapsed: () => panelRef.current?.isCollapsed() ?? false,
      resize: (sizePercent) => panelRef.current?.resize(`${sizePercent}%`),
    }), []);
    return (
      <ResizablePrimitive.Panel
        panelRef={panelRef}
        elementRef={setElement}
        defaultSize={percent(defaultSize)}
        minSize={percent(minSize)}
        maxSize={percent(maxSize)}
        collapsedSize={percent(collapsedSize)}
        // The content is clipped to the panel, as before the library moved it into an inner element.
        style={{ overflow: "hidden" }}
        {...props}
      >
        {children}
      </ResizablePrimitive.Panel>
    );
  },
);
ResizablePanel.displayName = "ResizablePanel";

type HandleProps = React.ComponentProps<typeof ResizablePrimitive.Separator> & {
  readonly withHandle?: boolean;
  /** Called with true when a pointer starts dragging the handle. */
  readonly onDragging?: (isDragging: boolean) => void;
};

// A separator in a vertical group is a horizontal line (aria-orientation="horizontal").
const ResizableHandle = ({ withHandle, onDragging, onPointerDown, className, ...props }: HandleProps) => (
  <ResizablePrimitive.Separator
    className={cn(
      "relative flex w-px items-center justify-center bg-border transition-colors after:absolute after:z-10 after:transition-colors hover:after:bg-primary data-[separator=hover]:after:bg-primary data-[separator=active]:after:bg-primary after:inset-y-0 after:left-1/2 after:w-1 after:-translate-x-1/2 focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring focus-visible:ring-offset-1 aria-[orientation=horizontal]:h-px aria-[orientation=horizontal]:w-full aria-[orientation=horizontal]:after:left-0 aria-[orientation=horizontal]:after:h-1 aria-[orientation=horizontal]:after:w-full aria-[orientation=horizontal]:after:-translate-y-1/2 aria-[orientation=horizontal]:after:translate-x-0 aria-[orientation=horizontal]:[&>div]:rotate-90",
      className,
    )}
    onPointerDown={(event) => {
      onDragging?.(true);
      onPointerDown?.(event);
    }}
    {...props}
  >
    {withHandle && (
      <div className="z-20 flex h-4 w-3 items-center justify-center rounded-sm border bg-border">
        <GripVertical className="h-2.5 w-2.5" />
      </div>
    )}
  </ResizablePrimitive.Separator>
);

export { ResizablePanelGroup, ResizablePanel, ResizableHandle };
