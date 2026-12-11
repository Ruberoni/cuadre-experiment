import { sql } from "drizzle-orm";
import { bigint, date, index, pgSchema, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const inventorySchema = pgSchema("inventory");

export const stockBalancesTable = inventorySchema.table("stock_balances", {
  productId: uuid("product_id").primaryKey(),
  onHandMilli: bigint("on_hand_milli", { mode: "bigint" }).notNull().default(sql`0`),
  totalValueUsdMinor: bigint("total_value_usd_minor", { mode: "bigint" }).notNull().default(sql`0`),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const stockMovementsTable = inventorySchema.table(
  "stock_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    productId: uuid("product_id").notNull(),
    movementDate: date("movement_date", { mode: "string" }).notNull(),
    direction: text("direction").notNull(),
    quantityMilli: bigint("quantity_milli", { mode: "bigint" }).notNull(),
    unitCostUsdMinor: bigint("unit_cost_usd_minor", { mode: "bigint" }).notNull(),
    totalCostUsdMinor: bigint("total_cost_usd_minor", { mode: "bigint" }).notNull(),
    balanceQuantityMilli: bigint("balance_quantity_milli", { mode: "bigint" }).notNull(),
    balanceValueUsdMinor: bigint("balance_value_usd_minor", { mode: "bigint" }).notNull(),
    balanceAverageCostUsdMinor: bigint("balance_average_cost_usd_minor", {
      mode: "bigint",
    }).notNull(),
    sourceType: text("source_type").notNull(),
    sourceId: uuid("source_id").notNull(),
    sourceReference: varchar("source_reference", { length: 64 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (table) => [index("stock_movements_product_created_idx").on(table.productId, table.createdAt)],
);

export type StockBalanceRow = typeof stockBalancesTable.$inferSelect;
export type StockMovementRow = typeof stockMovementsTable.$inferSelect;
