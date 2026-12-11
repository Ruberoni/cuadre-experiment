import type { StockMovementSource } from "@cuadre/contracts";
import { ok, type Result } from "@cuadre/shared-kernel";
import { applyInboundMovement, applyOutboundMovement } from "../domain/weighted-average.ts";
import type { InventoryRepository, StockBalance, StockMovement } from "./inventory-repository.ts";

export type RecordInboundStockInput = {
  readonly productId: string;
  readonly movementDate: string;
  readonly quantityMilli: bigint;
  readonly totalCostUsdMinor: bigint;
  readonly sourceType: StockMovementSource;
  readonly sourceId: string;
  readonly sourceReference: string;
};

export type RecordOutboundStockInput = {
  readonly productId: string;
  readonly movementDate: string;
  readonly quantityMilli: bigint;
  readonly sourceType: StockMovementSource;
  readonly sourceId: string;
  readonly sourceReference: string;
};

export async function recordInboundMovement(
  repo: InventoryRepository,
  input: RecordInboundStockInput,
): Promise<
  Result<{ balance: StockBalance; movement: StockMovement }, "INVALID_QUANTITY" | "NEGATIVE_COST">
> {
  const current = await repo.lockOrCreateBalance(input.productId);
  const calc = applyInboundMovement(
    {
      onHandMilli: current.onHandMilli,
      totalValueUsdMinor: current.totalValueUsdMinor,
    },
    {
      quantityMilli: input.quantityMilli,
      totalCostUsdMinor: input.totalCostUsdMinor,
    },
  );
  if (!calc.ok) {
    return calc;
  }

  const savedBalance = await repo.saveBalance(
    input.productId,
    calc.value.next.onHandMilli,
    calc.value.next.totalValueUsdMinor,
  );

  const movement = await repo.insertMovement({
    productId: input.productId,
    movementDate: input.movementDate,
    direction: "INBOUND",
    quantityMilli: calc.value.quantityMilli,
    unitCostUsdMinor: calc.value.unitCostUsdMinor,
    totalCostUsdMinor: calc.value.totalCostUsdMinor,
    balanceQuantityMilli: calc.value.next.onHandMilli,
    balanceValueUsdMinor: calc.value.next.totalValueUsdMinor,
    balanceAverageCostUsdMinor: calc.value.averageCostUsdMinor,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceReference: input.sourceReference,
  });

  return ok({ balance: savedBalance, movement });
}

export async function recordOutboundMovement(
  repo: InventoryRepository,
  input: RecordOutboundStockInput,
): Promise<
  Result<
    { balance: StockBalance; movement: StockMovement },
    "INVALID_QUANTITY" | "INSUFFICIENT_STOCK"
  >
> {
  const current = await repo.lockOrCreateBalance(input.productId);
  const calc = applyOutboundMovement(
    {
      onHandMilli: current.onHandMilli,
      totalValueUsdMinor: current.totalValueUsdMinor,
    },
    {
      quantityMilli: input.quantityMilli,
    },
  );
  if (!calc.ok) {
    return calc;
  }

  const savedBalance = await repo.saveBalance(
    input.productId,
    calc.value.next.onHandMilli,
    calc.value.next.totalValueUsdMinor,
  );

  const movement = await repo.insertMovement({
    productId: input.productId,
    movementDate: input.movementDate,
    direction: "OUTBOUND",
    quantityMilli: calc.value.quantityMilli,
    unitCostUsdMinor: calc.value.unitCostUsdMinor,
    totalCostUsdMinor: calc.value.totalCostUsdMinor,
    balanceQuantityMilli: calc.value.next.onHandMilli,
    balanceValueUsdMinor: calc.value.next.totalValueUsdMinor,
    balanceAverageCostUsdMinor: calc.value.averageCostUsdMinor,
    sourceType: input.sourceType,
    sourceId: input.sourceId,
    sourceReference: input.sourceReference,
  });

  return ok({ balance: savedBalance, movement });
}

export async function listAllStockBalances(
  repo: InventoryRepository,
): Promise<Result<readonly StockBalance[], never>> {
  const items = await repo.listBalances();
  return ok(items);
}

export async function getProductKardex(
  repo: InventoryRepository,
  productId: string,
): Promise<Result<{ balance: StockBalance; movements: readonly StockMovement[] }, never>> {
  const existingBalance = await repo.findBalance(productId);
  const balance: StockBalance = existingBalance ?? {
    productId,
    onHandMilli: 0n,
    totalValueUsdMinor: 0n,
    averageCostUsdMinor: 0n,
    updatedAt: new Date(0),
  };
  const movements = await repo.listMovementsForProduct(productId);
  return ok({ balance, movements });
}
