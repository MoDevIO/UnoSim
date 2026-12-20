import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Short visual label above a control, shown while the surrounding `group relative` element is
 * hovered or holds keyboard focus. Hidden from assistive technology: the control carries the same
 * text as its accessible name.
 */
export function HoverHint({ className, ...props }: Readonly<React.HTMLAttributes<HTMLSpanElement>>) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "pointer-events-none absolute bottom-full left-0 z-10 mb-1 hidden whitespace-nowrap rounded-md border bg-popover px-2 py-1 text-ui-xs text-popover-foreground shadow-md group-hover:block group-has-focus-visible:block",
        className,
      )}
      {...props}
    />
  );
}
