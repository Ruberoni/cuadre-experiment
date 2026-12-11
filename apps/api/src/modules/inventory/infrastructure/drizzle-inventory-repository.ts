import type { StockMovementDirection, StockMovementSource } from "@cuadre/contracts";
import { asc, eq } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type {
  InventoryRepository,
  StockBalance,
  StockMovement,
} from "../application/inventory-repository.ts";
import { deriveAverageCostUsdMinor } from "../domain/weighted-average.ts";
import {
  type StockBalanceRow,
  type StockMovementRow,
  stockBalancesTable,
  stockMovementsTable,
} from "./inventory.table.ts";

function balanceToDomain(row: StockBalanceRow): StockBalance {
  return {
    productId: row.productId,
    onHandMilli: row.onHandMilli,
    totalValueUsdMinor: row.totalValueUsdMinor,
    averageCostUsdMinor: deriveAverageCostUsdMinor({
      onHandMilli: row.onHandMilli,
      totalValueUsdMinor: row.totalValueUsdMinor,
    }),
    updatedAt: row.updatedAt,
  };
}

function movementToDomain(row: StockMovementRow): StockMovement {
  return {
    id: row.id,
    productId: row.productId,
    movementDate: row.movementDate,
    direction: row.direction as StockMovementDirection,
    quantityMilli: row.quantityMilli,
    unitCostUsdMinor: row.unitCostUsdMinor,
    totalCostUsdMinor: row.totalCostUsdMinor,
    balanceQuantityMilli: row.balanceQuantityMilli,
    balanceValueUsdMinor: row.balanceValueUsdMinor,
    balanceAverageCostUsdMinor: row.balanceAverageCostUsdMinor,
    sourceType: row.sourceType as StockMovementSource,
    sourceId: row.sourceId,
    sourceReference: row.sourceReference,
    createdAt: row.createdAt,
  };
}

export function createDrizzleInventoryRepository(db: DbExecutor): InventoryRepository {
  return {
    async listBalances() {
      const rows = await db.select().from(stockBalancesTable);
      return rows.map(balanceToDomain);
    },

    async findBalance(productId) {
      const rows = await db
        .select()
        .from(stockBalancesTable)
        .where(eq(stockBalancesTable.productId, productId))
        .limit(1);
      const row = rows[0];
      return row ? balanceToDomain(row) : null;
    },

    async lockOrCreateBalance(productId) {
      await db
        .insert(stockBalancesTable)
        .values({
          productId,
          onHandMilli: 0n,
          totalValueUsdMinor: 0n,
        })
        .onConflictDoNothing();

      const rows = await db
        .select()
        .from(stockBalancesTable)
        .where(eq(stockBalancesTable.productId, productId))
        .limit(1)
        .for("update");

      const row = rows[0];
      if (!row) {
        throw new Error(`Failed to lock stock balance for product ${productId}`);
      }
      return balanceToDomain(row);
    },

    async saveBalance(productId, onHandMilli, totalValueUsdMinor) {
      const rows = await db
        .update(stockBalancesTable)
        .set({
          onHandMilli,
          totalValueUsdMinor,
          updatedAt: new Date(),
        })
        .where(eq(stockBalancesTable.productId, productId))
        .returning();
      const row = rows[0];
      if (!row) {
        throw new Error(`Failed to update stock balance for product ${productId}`);
      }
      return balanceToDomain(row);
    },

    async insertMovement(input) {
      const rows = await db
        .insert(stockMovementsTable)
        .values({
          productId: input.productId,
          movementDate: input.movementDate,
          direction: input.direction,
          quantityMilli: input.quantityMilli,
          unitCostUsdMinor: input.unitCostUsdMinor,
          totalCostUsdMinor: input.totalCostUsdMinor,
          balanceQuantityMilli: input.balanceQuantityMilli,
          balanceValueUsdMinor: input.balanceValueUsdMinor,
          balanceAverageCostUsdMinor: input.balanceAverageCostUsdMinor,
          sourceType: input.sourceType,
          sourceId: input.sourceId,
          sourceReference: input.sourceReference,
        })
        .returning();
      const row = rows[0];
      if (!row) {
        throw new Error("Failed to insert stock movement");
      }
      return movementToDomain(row);
    },

    async listMovementsForProduct(productId) {
      const rows = await db
        .select()
        .from(stockMovementsTable)
        .where(eq(stockMovementsTable.productId, productId))
        .orderBy(asc(stockMovementsTable.createdAt), asc(stockMovementsTable.id));
      return rows.map(movementToDomain);
    },
  };
}
