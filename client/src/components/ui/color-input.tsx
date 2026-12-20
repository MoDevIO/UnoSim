import * as React from "react";

import { cn } from "@/lib/utils";

/**
 * Native color picker without its own box: it is visually hidden and opened by clicking the
 * label that wraps it, which draws the swatch. Keeps the picker keyboard- and screen-reader-reachable.
 */
export const ColorInput = React.forwardRef<HTMLInputElement, Omit<React.ComponentProps<"input">, "type">>(
  ({ className, ...props }, ref) => <input ref={ref} type="color" className={cn("sr-only", className)} {...props} />,
);
ColorInput.displayName = "ColorInput";
