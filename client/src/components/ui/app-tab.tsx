import * as React from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared visual root for editor tabs and semantic tab primitives. */
export const appTabClassName = "app-tab ui-type-tab";

interface AppTabProps extends React.HTMLAttributes<HTMLDivElement> {
  readonly active?: boolean;
}

export const AppTab = React.forwardRef<HTMLDivElement, AppTabProps>(
  ({ active, className, ...props }, ref) => (
    <div
      ref={ref}
      data-app-tab="true"
      {...(active === undefined ? {} : { "data-active": active ? "true" : "false" })}
      className={cn(
        appTabClassName,
        "group focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 data-[active=false]:text-muted-foreground",
        className,
      )}
      {...props}
    />
  ),
);
AppTab.displayName = "AppTab";

export const AppTabMain = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement>
>(({ className, type = "button", ...props }, ref) => (
  <button
    ref={ref}
    type={type}
    className={cn("app-tab__main ui-type-tab", className)}
    {...props}
  />
));
AppTabMain.displayName = "AppTabMain";

/** Close action of an editor tab: hidden until the tab is hovered, active or the action has focus. */
export const AppTabClose = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ComponentPropsWithoutRef<typeof Button>, "variant" | "size">
>(({ className, ...props }, ref) => (
  <Button
    ref={ref}
    variant="ghost"
    size="icon"
    className={cn(
      "opacity-0 transition-opacity group-hover:opacity-100 group-data-[active=true]:opacity-100 focus-visible:opacity-100",
      className,
    )}
    {...props}
  />
));
AppTabClose.displayName = "AppTabClose";
