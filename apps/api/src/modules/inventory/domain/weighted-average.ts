import {
  type Currency,
  convertVesToUsd,
  createMoney,
  divRoundHalfAwayFromZero,
  err,
  ok,
  QUANTITY_SCALE,
  type Rate,
  type Result,
} from "@cuadre/shared-kernel";

export type StockPosition = {
  readonly onHandMilli: bigint;
  readonly totalValueUsdMinor: bigint;
};

export const EMPTY_STOCK_POSITION: StockPosition = {
  onHandMilli: 0n,
  totalValueUsdMinor: 0n,
};

export type StockMovementCalculation = {
  readonly next: StockPosition;
  readonly quantityMilli: bigint;
  readonly unitCostUsdMinor: bigint;
  readonly totalCostUsdMinor: bigint;
  readonly averageCostUsdMinor: bigint;
};

/**
 * Derives the weighted average unit cost (per 1.000 unit) in USD minor units
 * from total stock value and on-hand quantity (ADR-007).
 * Never stored rounded; derived on demand.
 */
export function deriveAverageCostUsdMinor(position: StockPosition): bigint {
  if (position.onHandMilli <= 0n) {
    return 0n;
  }
  return divRoundHalfAwayFromZero(
    position.totalValueUsdMinor * QUANTITY_SCALE,
    position.onHandMilli,
  );
}

/**
 * Converts a line's subtotal (excluding IVA) in document currency into USD minor units
 * using the goods receipt's frozen rate (ADR-007).
 */
export function convertLineCostToUsdMinor(
  subtotalMinor: bigint,
  currency: Currency,
  frozenRate: Rate,
): Result<bigint, "NEGATIVE_COST" | "MONEY_OVERFLOW"> {
  if (subtotalMinor < 0n) {
    return err("NEGATIVE_COST");
  }
  if (currency === "USD") {
    return ok(subtotalMinor);
  }
  const asMoney = createMoney(Number(subtotalMinor), "VES");
  if (!asMoney.ok) {
    return err("MONEY_OVERFLOW");
  }
  const converted = convertVesToUsd(asMoney.value, frozenRate);
  if (!converted.ok) {
    return err("MONEY_OVERFLOW");
  }
  return ok(BigInt(converted.value.amountMinor));
}

/**
 * Applies an inbound stock movement to the current position (ADR-007).
 * Total stock value and quantity increase; average is derived from them.
 */
export function applyInboundMovement(
  current: StockPosition,
  input: { readonly quantityMilli: bigint; readonly totalCostUsdMinor: bigint },
): Result<StockMovementCalculation, "INVALID_QUANTITY" | "NEGATIVE_COST"> {
  if (input.quantityMilli <= 0n) {
    return err("INVALID_QUANTITY");
  }
  if (input.totalCostUsdMinor < 0n) {
    return err("NEGATIVE_COST");
  }

  const next: StockPosition = {
    onHandMilli: current.onHandMilli + input.quantityMilli,
    totalValueUsdMinor: current.totalValueUsdMinor + input.totalCostUsdMinor,
  };

  const unitCostUsdMinor = divRoundHalfAwayFromZero(
    input.totalCostUsdMinor * QUANTITY_SCALE,
    input.quantityMilli,
  );
  const averageCostUsdMinor = deriveAverageCostUsdMinor(next);

  return ok({
    next,
    quantityMilli: input.quantityMilli,
    unitCostUsdMinor,
    totalCostUsdMinor: input.totalCostUsdMinor,
    averageCostUsdMinor,
  });
}

/**
 * Applies an outbound stock movement to the current position (ADR-007).
 * Rejects negative stock with INSUFFICIENT_STOCK.
 * Emptying stock takes the whole remaining value so value is exactly 0 when stock is 0.
 */
export function applyOutboundMovement(
  current: StockPosition,
  input: { readonly quantityMilli: bigint },
): Result<StockMovementCalculation, "INVALID_QUANTITY" | "INSUFFICIENT_STOCK"> {
  if (input.quantityMilli <= 0n) {
    return err("INVALID_QUANTITY");
  }
  if (input.quantityMilli > current.onHandMilli) {
    return err("INSUFFICIENT_STOCK");
  }

  const unitCostUsdMinor = deriveAverageCostUsdMinor(current);

  if (input.quantityMilli === current.onHandMilli) {
    return ok({
      next: EMPTY_STOCK_POSITION,
      quantityMilli: input.quantityMilli,
      unitCostUsdMinor,
      totalCostUsdMinor: current.totalValueUsdMinor,
      averageCostUsdMinor: 0n,
    });
  }

  const totalCostUsdMinor = divRoundHalfAwayFromZero(
    current.totalValueUsdMinor * input.quantityMilli,
    current.onHandMilli,
  );
  const next: StockPosition = {
    onHandMilli: current.onHandMilli - input.quantityMilli,
    totalValueUsdMinor: current.totalValueUsdMinor - totalCostUsdMinor,
  };

  return ok({
    next,
    quantityMilli: input.quantityMilli,
    unitCostUsdMinor,
    totalCostUsdMinor,
    averageCostUsdMinor: deriveAverageCostUsdMinor(next),
  });
}
