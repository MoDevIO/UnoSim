import * as React from "react";

import { cn } from "@/lib/utils";

interface ListItemButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "aria-pressed"> {
  /** Marks the chosen entry of a selectable list; exposed as aria-pressed. */
  readonly selected: boolean;
}

/** Selectable multi-line entry of a list, such as a catalog result. */
export const ListItemButton = React.forwardRef<HTMLButtonElement, ListItemButtonProps>(
  ({ className, selected, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      aria-pressed={selected}
      className={cn(
        "multiline-btn flex w-full flex-col items-start gap-0.5 rounded px-2 py-1.5 text-left transition-colors hover:bg-muted/60 aria-pressed:bg-muted aria-pressed:hover:bg-muted focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  ),
);
ListItemButton.displayName = "ListItemButton";
