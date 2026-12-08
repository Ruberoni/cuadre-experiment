import { integer, pgSchema, text, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const catalogSchema = pgSchema("catalog");

export const productsTable = catalogSchema.table("products", {
  id: uuid("id").defaultRandom().primaryKey(),
  sku: varchar("sku", { length: 20 }).notNull().unique(),
  name: varchar("name", { length: 120 }).notNull(),
  unitOfMeasure: text("unit_of_measure").notNull(),
  salePriceMinor: integer("sale_price_minor").notNull(),
  ivaRate: text("iva_rate").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ProductRow = typeof productsTable.$inferSelect;
