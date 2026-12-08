import { cva, type VariantProps } from "class-variance-authority";
import type * as React from "react";
import { cn } from "@/lib/utils";

const alertVariants = cva("rounded-sm border px-3 py-2 text-xs leading-relaxed", {
  variants: {
    variant: {
      default: "border-border bg-surface-muted text-foreground",
      destructive: "border-destructive bg-destructive-surface text-destructive",
      warning: "border-warning bg-warning-surface text-warning",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type AlertProps = React.HTMLAttributes<HTMLDivElement> & VariantProps<typeof alertVariants>;

export function Alert({ className, variant, ...props }: AlertProps) {
  return <div role="alert" className={cn(alertVariants({ variant }), className)} {...props} />;
}
