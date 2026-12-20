import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";

import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "ui-type-toolbar inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border border-transparent font-medium ring-offset-background transition-colors focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 py-0 [&_svg]:pointer-events-none [&_svg]:size-4 [&_svg]:shrink-0 h-[var(--ui-button-height)]",
  {
    variants: {
      variant: {
        default:
          "bg-primary text-primary-foreground shadow-xs hover:bg-primary-hover",
        outline:
          "text-foreground shadow-xs hover:border-border hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground shadow-xs",
        ghost:
          "bg-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground",
        // Full-width row in a navigable list. The list draws the keyboard selection itself,
        // so the row drops its focus ring and its hover surface while keyboard navigation is on.
        menuRow:
          "w-full justify-start bg-transparent text-left text-muted-foreground hover:bg-accent hover:text-accent-foreground focus:outline-hidden focus:ring-0 focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 [*[data-keyboard-nav='true']_&]:hover:bg-transparent [*[data-keyboard-nav='true']_&]:hover:text-current",
        // Round toggle in a floating navigation bar; aria-pressed marks the selected entry.
        navToggle:
          "rounded-full bg-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary-hover",
        // Pause segment attached to the right edge of the simulate button; the parent positions it.
        pauseEnd:
          "justify-start rounded-l-none border-0 border-l border-orange-500/50 bg-yellow-400/90 hover:bg-yellow-400 focus-visible:ring-inset focus-visible:ring-offset-0 [&_svg]:size-3",
        // Color preset; its fill comes from the style prop, aria-pressed marks the chosen one.
        swatch:
          "shadow-xs hover:border-border aria-pressed:ring-2 aria-pressed:ring-ring aria-pressed:ring-offset-1",
      },
      size: {
        /* use the shared CSS variable for consistent button height */
        default: "h-[var(--ui-button-height)] px-4",
        sm: "h-[var(--ui-button-height)] rounded-md px-3",
        lg: "h-[var(--ui-button-height)] rounded-md px-6",
        icon:
          "h-[var(--ui-button-height)] w-[var(--ui-button-height)] shrink-0 p-0",
        iconLg:
          "h-[var(--ui-button-height)] w-[var(--ui-button-height)] shrink-0 p-0 [&_svg]:size-5",
        swatch: "h-6 w-6 shrink-0 rounded-sm p-0",
        // Fills the height its parent gives it (positioned segments).
        fill: "h-auto px-2",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

interface ButtonProps
  extends
    React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  readonly asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  },
);
Button.displayName = "Button";

export { Button, buttonVariants };
