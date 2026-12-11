import { z } from "@hono/zod-openapi";
import { isoDateSchema } from "./exchange-rates.ts";

export const STOCK_MOVEMENT_DIRECTIONS = ["INBOUND", "OUTBOUND"] as const;
export const stockMovementDirectionSchema = z
  .enum(STOCK_MOVEMENT_DIRECTIONS)
  .openapi("StockMovementDirection");
export type StockMovementDirection = z.infer<typeof stockMovementDirectionSchema>;

export const STOCK_MOVEMENT_SOURCES = ["GOODS_RECEIPT", "OPENING_SEED", "INVOICE"] as const;
export const stockMovementSourceSchema = z
  .enum(STOCK_MOVEMENT_SOURCES)
  .openapi("StockMovementSource");
export type StockMovementSource = z.infer<typeof stockMovementSourceSchema>;

export const stockBalanceSchema = z
  .object({
    productId: z.string().uuid(),
    onHandMilli: z.number().int().nonnegative(),
    totalValueUsdMinor: z.number().int().nonnegative(),
    averageCostUsdMinor: z.number().int().nonnegative(),
    updatedAt: z.string().datetime(),
  })
  .openapi("StockBalance");

export type StockBalanceDto = z.infer<typeof stockBalanceSchema>;

export const stockMovementSchema = z
  .object({
    id: z.string().uuid(),
    productId: z.string().uuid(),
    movementDate: isoDateSchema,
    direction: stockMovementDirectionSchema,
    quantityMilli: z.number().int().positive(),
    unitCostUsdMinor: z.number().int().nonnegative(),
    totalCostUsdMinor: z.number().int().nonnegative(),
    balanceQuantityMilli: z.number().int().nonnegative(),
    balanceValueUsdMinor: z.number().int().nonnegative(),
    balanceAverageCostUsdMinor: z.number().int().nonnegative(),
    sourceType: stockMovementSourceSchema,
    sourceId: z.string().uuid(),
    sourceReference: z.string(),
    createdAt: z.string().datetime(),
  })
  .openapi("StockMovement");

export type StockMovementDto = z.infer<typeof stockMovementSchema>;

export const listStockBalancesResponseSchema = z
  .object({
    items: z.array(stockBalanceSchema),
  })
  .openapi("ListStockBalancesResponse");

export type ListStockBalancesResponse = z.infer<typeof listStockBalancesResponseSchema>;

export const kardexResponseSchema = z
  .object({
    balance: stockBalanceSchema,
    movements: z.array(stockMovementSchema),
  })
  .openapi("KardexResponse");

export type KardexResponse = z.infer<typeof kardexResponseSchema>;
