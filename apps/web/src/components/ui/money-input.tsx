import type { Currency } from "@cuadre/shared-kernel";
import type * as React from "react";
import { currencySymbol } from "@/lib/format";
import { cn } from "@/lib/utils";

export type MoneyInputProps = Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> & {
  readonly currency: Currency;
};

export function MoneyInput({ currency, className, ...props }: MoneyInputProps) {
  const symbol = currencySymbol(currency);

  return (
    <div className="relative flex items-center">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-2.5 select-none text-xs font-medium text-foreground-muted"
      >
        {symbol}
      </span>
      <input
        type="text"
        inputMode="decimal"
        className={cn(
          "flex h-8 w-full rounded-sm border border-border-strong bg-surface pr-2.5 pl-8 text-right text-sm tabular-nums text-foreground placeholder:text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70",
          className,
        )}
        {...props}
      />
    </div>
  );
}
