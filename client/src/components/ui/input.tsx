import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const inputVariants = cva(
  "flex w-full border border-input bg-background ring-offset-background file:border-0 file:bg-transparent file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      density: {
        default: "h-[var(--ui-button-height)] rounded-md px-3 py-2 text-ui-md file:text-ui-sm md:text-ui-sm",
        compact: "rounded px-2 py-1 text-ui-xs file:text-ui-xs",
      },
    },
    defaultVariants: { density: "default" },
  },
);

/**
 * Text field. `density` picks the variant (`compact` matches Select `sm`); it is
 * not called `size` because that is a native `<input>` attribute (visible width).
 */
const Input = React.forwardRef<
  HTMLInputElement,
  React.ComponentProps<"input"> & VariantProps<typeof inputVariants>
>(({ className, type, density, ...props }, ref) => {
  // `text-foreground` is appended after cn(): tailwind-merge would treat the custom `text-ui-xs`
  // font size as a conflicting text color and drop it.
  const merged = cn(inputVariants({ density }), className);
  const composed = density === "compact" ? `${merged} text-foreground` : merged;
  return (
    <input
      type={type}
      className={composed}
      ref={ref}
      {...props}
    />
  );
});
Input.displayName = "Input";

export { Input };
