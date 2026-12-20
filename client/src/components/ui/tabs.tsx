import * as React from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";

import { AppTab } from "@/components/ui/app-tab";
import { cn } from "@/lib/utils";
import { getStatusTextClass, type ApplicationStatus } from "@/lib/status-semantics";

const Tabs = TabsPrimitive.Root;

const TabsList = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn(
      // Keep defaults minimal; let callers control spacing/scroll/background
      "flex items-center justify-start gap-2 rounded-none",
      className,
    )}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

interface TabsTriggerProps
  extends Omit<React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>, "asChild"> {
  /** Colors the label by application status in every state; without it, inactive tabs are muted. */
  readonly status?: ApplicationStatus;
}

const TabsTrigger = React.forwardRef<HTMLDivElement, TabsTriggerProps>(
  ({ className, children, status, ...props }, ref) => (
    <TabsPrimitive.Trigger asChild {...props}>
      <AppTab
        ref={ref}
        className={cn(
          "justify-center whitespace-nowrap disabled:pointer-events-none disabled:opacity-50",
          status === undefined
            ? "data-[state=inactive]:text-muted-foreground"
            : getStatusTextClass(status),
          className,
        )}
      >
        {children}
      </AppTab>
    </TabsPrimitive.Trigger>
  ),
);
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

const TabsContent = React.forwardRef<
  React.ComponentRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn(
      "mt-2 ring-offset-background focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 data-[state=inactive]:hidden",
      className,
    )}
    {...props}
  />
));
TabsContent.displayName = TabsPrimitive.Content.displayName;

export { Tabs, TabsList, TabsTrigger, TabsContent };
