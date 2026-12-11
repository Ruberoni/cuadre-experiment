import { sql } from "drizzle-orm";
import {
  bigint,
  check,
  date,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const salesSchema = pgSchema("sales");

export const salesOrderNumberSeq = salesSchema.sequence("sales_order_number_seq", {
  startWith: 1,
  increment: 1,
});

/**
 * Single-row transactional counter for gapless sequential 8-digit invoice numbers (ADR-013).
 * Unlike PostgreSQL sequences, row updates roll back cleanly if issuing fails (e.g. INSUFFICIENT_STOCK).
 */
export const invoiceNumberCounterTable = salesSchema.table(
  "invoice_number_counter",
  {
    id: integer("id").primaryKey(),
    lastNumber: bigint("last_number", { mode: "bigint" }).notNull().default(sql`0`),
  },
  (table) => [check("invoice_number_counter_singleton", sql`${table.id} = 1`)],
);

export const salesOrdersTable = salesSchema.table("sales_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderNumber: varchar("order_number", { length: 32 }).notNull().unique(),
  customerId: uuid("customer_id").notNull(),
  customerLegalName: varchar("customer_legal_name", { length: 160 }).notNull(),
  customerRif: varchar("customer_rif", { length: 12 }).notNull(),
  currency: text("currency").notNull().default("USD"),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  status: text("status").notNull().default("DRAFT"),
  invoicedByInvoiceId: uuid("invoiced_by_invoice_id"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  subtotalUsdMinor: bigint("subtotal_usd_minor", { mode: "bigint" }).notNull(),
  baseGeneralUsdMinor: bigint("base_general_usd_minor", { mode: "bigint" }).notNull(),
  ivaGeneralUsdMinor: bigint("iva_general_usd_minor", { mode: "bigint" }).notNull(),
  baseReducedUsdMinor: bigint("base_reduced_usd_minor", { mode: "bigint" }).notNull(),
  ivaReducedUsdMinor: bigint("iva_reduced_usd_minor", { mode: "bigint" }).notNull(),
  baseExemptUsdMinor: bigint("base_exempt_usd_minor", { mode: "bigint" }).notNull(),
  ivaTotalUsdMinor: bigint("iva_total_usd_minor", { mode: "bigint" }).notNull(),
  totalUsdMinor: bigint("total_usd_minor", { mode: "bigint" }).notNull(),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const salesOrderLinesTable = salesSchema.table("sales_order_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  salesOrderId: uuid("sales_order_id")
    .notNull()
    .references(() => salesOrdersTable.id, { onDelete: "cascade" }),
  lineNumber: integer("line_number").notNull(),
  productId: uuid("product_id").notNull(),
  productSku: varchar("product_sku", { length: 20 }).notNull(),
  productName: varchar("product_name", { length: 120 }).notNull(),
  unitOfMeasure: text("unit_of_measure").notNull(),
  ivaRate: text("iva_rate").notNull(),
  quantityMilli: bigint("quantity_milli", { mode: "bigint" }).notNull(),
  unitPriceUsdMinor: bigint("unit_price_usd_minor", { mode: "bigint" }).notNull(),
  lineSubtotalUsdMinor: bigint("line_subtotal_usd_minor", { mode: "bigint" }).notNull(),
});

export const invoicesTable = salesSchema.table("invoices", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceNumber: varchar("invoice_number", { length: 16 }).unique(),
  salesOrderId: uuid("sales_order_id")
    .notNull()
    .unique()
    .references(() => salesOrdersTable.id, { onDelete: "restrict" }),
  salesOrderNumber: varchar("sales_order_number", { length: 32 }).notNull(),
  customerId: uuid("customer_id").notNull(),
  customerLegalName: varchar("customer_legal_name", { length: 160 }).notNull(),
  customerRif: varchar("customer_rif", { length: 12 }).notNull(),
  customerAddress: text("customer_address"),
  companyLegalName: varchar("company_legal_name", { length: 160 }).notNull(),
  companyRif: varchar("company_rif", { length: 16 }).notNull(),
  companyAddress: text("company_address").notNull(),
  currency: text("currency").notNull(),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  status: text("status").notNull().default("DRAFT"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
  baseGeneralMinor: bigint("base_general_minor", { mode: "bigint" }).notNull(),
  ivaGeneralMinor: bigint("iva_general_minor", { mode: "bigint" }).notNull(),
  baseReducedMinor: bigint("base_reduced_minor", { mode: "bigint" }).notNull(),
  ivaReducedMinor: bigint("iva_reduced_minor", { mode: "bigint" }).notNull(),
  baseExemptMinor: bigint("base_exempt_minor", { mode: "bigint" }).notNull(),
  ivaTotalMinor: bigint("iva_total_minor", { mode: "bigint" }).notNull(),
  totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
  vesEquivalentSubtotalMinor: bigint("ves_equivalent_subtotal_minor", { mode: "bigint" }),
  vesEquivalentIvaTotalMinor: bigint("ves_equivalent_iva_total_minor", { mode: "bigint" }),
  vesEquivalentTotalMinor: bigint("ves_equivalent_total_minor", { mode: "bigint" }),
  outstandingBalanceMinor: bigint("outstanding_balance_minor", { mode: "bigint" })
    .notNull()
    .default(sql`0`),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const invoiceLinesTable = salesSchema.table("invoice_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoicesTable.id, { onDelete: "cascade" }),
  salesOrderLineId: uuid("sales_order_line_id").notNull(),
  lineNumber: integer("line_number").notNull(),
  productId: uuid("product_id").notNull(),
  productSku: varchar("product_sku", { length: 20 }).notNull(),
  productName: varchar("product_name", { length: 120 }).notNull(),
  unitOfMeasure: text("unit_of_measure").notNull(),
  ivaRate: text("iva_rate").notNull(),
  quantityMilli: bigint("quantity_milli", { mode: "bigint" }).notNull(),
  unitPriceUsdMinor: bigint("unit_price_usd_minor", { mode: "bigint" }).notNull(),
  unitPriceMinor: bigint("unit_price_minor", { mode: "bigint" }).notNull(),
  lineSubtotalMinor: bigint("line_subtotal_minor", { mode: "bigint" }).notNull(),
});

export type SalesOrderRow = typeof salesOrdersTable.$inferSelect;
export type SalesOrderLineRow = typeof salesOrderLinesTable.$inferSelect;
export type InvoiceRow = typeof invoicesTable.$inferSelect;
export type InvoiceLineRow = typeof invoiceLinesTable.$inferSelect;
