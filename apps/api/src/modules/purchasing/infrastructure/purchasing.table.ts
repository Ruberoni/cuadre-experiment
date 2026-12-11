import { sql } from "drizzle-orm";
import {
  bigint,
  date,
  integer,
  pgSchema,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const purchasingSchema = pgSchema("purchasing");

export const purchaseOrderNumberSeq = purchasingSchema.sequence("purchase_order_number_seq", {
  startWith: 1,
  increment: 1,
});

export const goodsReceiptNumberSeq = purchasingSchema.sequence("goods_receipt_number_seq", {
  startWith: 1,
  increment: 1,
});

export const purchaseOrdersTable = purchasingSchema.table("purchase_orders", {
  id: uuid("id").defaultRandom().primaryKey(),
  orderNumber: varchar("order_number", { length: 32 }).notNull().unique(),
  supplierId: uuid("supplier_id").notNull(),
  supplierLegalName: varchar("supplier_legal_name", { length: 160 }).notNull(),
  supplierRif: varchar("supplier_rif", { length: 12 }).notNull(),
  currency: text("currency").notNull(),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  status: text("status").notNull().default("DRAFT"),
  closedByGoodsReceiptId: uuid("closed_by_goods_receipt_id"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
  ivaTotalMinor: bigint("iva_total_minor", { mode: "bigint" }).notNull(),
  totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const purchaseOrderLinesTable = purchasingSchema.table("purchase_order_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  purchaseOrderId: uuid("purchase_order_id")
    .notNull()
    .references(() => purchaseOrdersTable.id, { onDelete: "cascade" }),
  lineNumber: integer("line_number").notNull(),
  productId: uuid("product_id").notNull(),
  productSku: varchar("product_sku", { length: 20 }).notNull(),
  productName: varchar("product_name", { length: 120 }).notNull(),
  unitOfMeasure: text("unit_of_measure").notNull(),
  ivaRate: text("iva_rate").notNull(),
  quantityMilli: bigint("quantity_milli", { mode: "bigint" }).notNull(),
  unitCostMinor: bigint("unit_cost_minor", { mode: "bigint" }).notNull(),
  lineSubtotalMinor: bigint("line_subtotal_minor", { mode: "bigint" }).notNull(),
});

export const goodsReceiptsTable = purchasingSchema.table("goods_receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  receiptNumber: varchar("receipt_number", { length: 32 }).notNull().unique(),
  purchaseOrderId: uuid("purchase_order_id")
    .notNull()
    .unique()
    .references(() => purchaseOrdersTable.id, { onDelete: "restrict" }),
  purchaseOrderNumber: varchar("purchase_order_number", { length: 32 }).notNull(),
  supplierId: uuid("supplier_id").notNull(),
  supplierLegalName: varchar("supplier_legal_name", { length: 160 }).notNull(),
  supplierRif: varchar("supplier_rif", { length: 12 }).notNull(),
  currency: text("currency").notNull(),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  supplierInvoiceNumber: varchar("supplier_invoice_number", { length: 64 }).notNull(),
  controlNumber: varchar("control_number", { length: 64 }).notNull(),
  status: text("status").notNull().default("DRAFT"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  subtotalMinor: bigint("subtotal_minor", { mode: "bigint" }).notNull(),
  ivaTotalMinor: bigint("iva_total_minor", { mode: "bigint" }).notNull(),
  totalMinor: bigint("total_minor", { mode: "bigint" }).notNull(),
  outstandingBalanceMinor: bigint("outstanding_balance_minor", { mode: "bigint" })
    .notNull()
    .default(sql`0`),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const goodsReceiptLinesTable = purchasingSchema.table("goods_receipt_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  goodsReceiptId: uuid("goods_receipt_id")
    .notNull()
    .references(() => goodsReceiptsTable.id, { onDelete: "cascade" }),
  purchaseOrderLineId: uuid("purchase_order_line_id").notNull(),
  lineNumber: integer("line_number").notNull(),
  productId: uuid("product_id").notNull(),
  productSku: varchar("product_sku", { length: 20 }).notNull(),
  productName: varchar("product_name", { length: 120 }).notNull(),
  unitOfMeasure: text("unit_of_measure").notNull(),
  ivaRate: text("iva_rate").notNull(),
  orderedQuantityMilli: bigint("ordered_quantity_milli", { mode: "bigint" }).notNull(),
  receivedQuantityMilli: bigint("received_quantity_milli", { mode: "bigint" }).notNull(),
  unitCostMinor: bigint("unit_cost_minor", { mode: "bigint" }).notNull(),
  lineSubtotalMinor: bigint("line_subtotal_minor", { mode: "bigint" }).notNull(),
});

export type PurchaseOrderRow = typeof purchaseOrdersTable.$inferSelect;
export type PurchaseOrderLineRow = typeof purchaseOrderLinesTable.$inferSelect;
export type GoodsReceiptRow = typeof goodsReceiptsTable.$inferSelect;
export type GoodsReceiptLineRow = typeof goodsReceiptLinesTable.$inferSelect;
