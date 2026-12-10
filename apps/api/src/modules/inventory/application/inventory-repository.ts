import type { StockMovementDirection, StockMovementSource } from "@cuadre/contracts";

export type StockBalance = {
  readonly productId: string;
  readonly onHandMilli: bigint;
  readonly totalValueUsdMinor: bigint;
  readonly averageCostUsdMinor: bigint;
  readonly updatedAt: Date;
};

export type StockMovement = {
  readonly id: string;
  readonly productId: string;
  readonly movementDate: string;
  readonly direction: StockMovementDirection;
  readonly quantityMilli: bigint;
  readonly unitCostUsdMinor: bigint;
  readonly totalCostUsdMinor: bigint;
  readonly balanceQuantityMilli: bigint;
  readonly balanceValueUsdMinor: bigint;
  readonly balanceAverageCostUsdMinor: bigint;
  readonly sourceType: StockMovementSource;
  readonly sourceId: string;
  readonly sourceReference: string;
  readonly createdAt: Date;
};

export type InsertStockMovementInput = Omit<StockMovement, "id" | "createdAt">;

export interface InventoryRepository {
  listBalances(): Promise<readonly StockBalance[]>;
  findBalance(productId: string): Promise<StockBalance | null>;
  lockOrCreateBalance(productId: string): Promise<StockBalance>;
  saveBalance(
    productId: string,
    onHandMilli: bigint,
    totalValueUsdMinor: bigint,
  ): Promise<StockBalance>;
  insertMovement(input: InsertStockMovementInput): Promise<StockMovement>;
  listMovementsForProduct(productId: string): Promise<readonly StockMovement[]>;
}
