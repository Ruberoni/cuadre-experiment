import type { DbExecutor } from "../../db/client.ts";
import type { StockBalance, StockMovement } from "./application/inventory-repository.ts";
import {
  getProductKardex,
  type RecordInboundStockInput,
  type RecordOutboundStockInput,
  recordInboundMovement,
  recordOutboundMovement,
} from "./application/use-cases.ts";
import { convertLineCostToUsdMinor } from "./domain/weighted-average.ts";
import { createInventoryRoutes } from "./http/inventory.routes.ts";
import { createDrizzleInventoryRepository } from "./infrastructure/drizzle-inventory-repository.ts";

export {
  convertLineCostToUsdMinor,
  createInventoryRoutes,
  type RecordInboundStockInput,
  type RecordOutboundStockInput,
  type StockBalance,
  type StockMovement,
};

export function recordInboundStock(db: DbExecutor, input: RecordInboundStockInput) {
  return recordInboundMovement(createDrizzleInventoryRepository(db), input);
}

export function recordOutboundStock(db: DbExecutor, input: RecordOutboundStockInput) {
  return recordOutboundMovement(createDrizzleInventoryRepository(db), input);
}

export function getKardexForProduct(db: DbExecutor, productId: string) {
  return getProductKardex(createDrizzleInventoryRepository(db), productId);
}
