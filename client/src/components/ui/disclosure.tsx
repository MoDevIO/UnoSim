import * as React from "react";

import { cn } from "@/lib/utils";

/** Toggle line of a native <details> element, with a visible keyboard focus ring. */
export const DisclosureSummary = React.forwardRef<HTMLElement, React.HTMLAttributes<HTMLElement>>(
  ({ className, ...props }, ref) => (
    <summary
      ref={ref}
      className={cn(
        "cursor-pointer rounded-sm focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  ),
);
DisclosureSummary.displayName = "DisclosureSummary";
