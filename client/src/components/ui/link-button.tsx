import * as React from "react";

import { cn } from "@/lib/utils";

/** Inline text action in running text or table cells: reads as a link, acts as a button. */
export const LinkButton = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn(
      "inline-flex rounded-xs text-accent-cyan underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
      className,
    )}
    {...props}
  />
));
LinkButton.displayName = "LinkButton";
