import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center rounded-sm border px-1.5 py-0.5 text-xs font-medium leading-tight",
  {
    variants: {
      variant: {
        default: "border-border bg-surface-muted text-foreground",
        primary: "border-primary bg-sidebar-active text-sidebar-active-foreground",
        success: "border-success bg-success-surface text-success",
        warning: "border-warning bg-warning-surface text-warning",
        destructive: "border-destructive bg-destructive-surface text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  },
);

export type BadgeProps = React.HTMLAttributes<HTMLSpanElement> & VariantProps<typeof badgeVariants>;

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
