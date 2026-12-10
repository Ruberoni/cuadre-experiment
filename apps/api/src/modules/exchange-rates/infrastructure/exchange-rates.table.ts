import { bigint, boolean, date, pgSchema, timestamp, uuid } from "drizzle-orm/pg-core";

export const exchangeRatesSchema = pgSchema("exchange_rates");

export const exchangeRatesTable = exchangeRatesSchema.table("exchange_rates", {
  id: uuid("id").defaultRandom().primaryKey(),
  effectiveDate: date("effective_date", { mode: "string" }).notNull().unique(),
  rateScaled: bigint("rate_scaled", { mode: "bigint" }).notNull(),
  frozen: boolean("frozen").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ExchangeRateRow = typeof exchangeRatesTable.$inferSelect;
