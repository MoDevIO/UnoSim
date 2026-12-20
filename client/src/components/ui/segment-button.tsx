import * as React from "react";

import { cn } from "@/lib/utils";

interface SegmentButtonProps extends Omit<React.ComponentProps<"button">, "role" | "aria-selected"> {
  /** The chosen segment; exposed as aria-selected on a tab. */
  readonly selected: boolean;
}

/** One segment of a small switcher (for example the serial port). Selected segments get the muted surface. */
export const SegmentButton = React.forwardRef<HTMLButtonElement, SegmentButtonProps>(
  ({ className, selected, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      role="tab"
      aria-selected={selected}
      className={cn(
        "rounded px-2 py-0.5 font-mono text-ui-xs transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        selected ? "bg-muted text-foreground" : "text-muted-foreground hover:text-foreground",
        className,
      )}
      {...props}
    />
  ),
);
SegmentButton.displayName = "SegmentButton";
