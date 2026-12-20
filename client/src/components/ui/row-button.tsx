import * as React from "react";

import { cn } from "@/lib/utils";

/** Full-width, left-aligned row that acts as one button, such as a parser message. */
export const RowButton = React.forwardRef<HTMLButtonElement, React.ComponentProps<"button">>(
  ({ className, type = "button", ...props }, ref) => (
    <button
      ref={ref}
      type={type}
      className={cn(
        "parser-message-btn block w-full cursor-pointer p-2 text-left focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
        className,
      )}
      {...props}
    />
  ),
);
RowButton.displayName = "RowButton";
