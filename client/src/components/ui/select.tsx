import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

// Appended after cn(): tailwind-merge does not know the custom `text-ui-*` font sizes and would
// drop one of `text-ui-xs` / `text-foreground` as a conflicting text color.
const TEXT_COLOR = "text-foreground";

const selectVariants = cva(
  "border border-input bg-background focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
  {
    variants: {
      size: {
        default: "h-[var(--ui-button-height)] rounded-md px-3 text-ui-sm",
        sm: "rounded px-2 py-1 text-ui-xs",
      },
    },
    defaultVariants: { size: "default" },
  },
);

/**
 * Native `<select>` with the look and states of Input. The DOM element stays a
 * `<select>` (role combobox), so keyboard handling, `selectOption` in E2E and
 * assistive technology keep working. `size: sm` is the compact filter look.
 * Unlike HTML's `size` attribute (visible rows), `size` here picks the variant.
 */
export const Select = React.forwardRef<
  HTMLSelectElement,
  Omit<React.ComponentProps<"select">, "size"> & VariantProps<typeof selectVariants>
>(({ className, size, ...props }, ref) => (
  <select ref={ref} className={`${cn(selectVariants({ size }), className)} ${TEXT_COLOR}`} {...props} />
));
Select.displayName = "Select";
