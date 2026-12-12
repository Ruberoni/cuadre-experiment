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

export const billingSchema = pgSchema("billing");

export const receiptNumberSeq = billingSchema.sequence("receipt_number_seq", {
  startWith: 1,
  increment: 1,
});

export const paymentNumberSeq = billingSchema.sequence("payment_number_seq", {
  startWith: 1,
  increment: 1,
});

export const receiptsTable = billingSchema.table("receipts", {
  id: uuid("id").defaultRandom().primaryKey(),
  receiptNumber: varchar("receipt_number", { length: 32 }).notNull().unique(),
  invoiceId: uuid("invoice_id").notNull(),
  invoiceNumber: varchar("invoice_number", { length: 16 }).notNull(),
  invoiceCurrency: text("invoice_currency").notNull(),
  customerId: uuid("customer_id").notNull(),
  customerLegalName: varchar("customer_legal_name", { length: 160 }).notNull(),
  customerRif: varchar("customer_rif", { length: 12 }).notNull(),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  currency: text("currency").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  igtfRatePercent: integer("igtf_rate_percent").notNull().default(0),
  igtfAmountMinor: bigint("igtf_amount_minor", { mode: "bigint" }).notNull(),
  totalChargedMinor: bigint("total_charged_minor", { mode: "bigint" }).notNull(),
  appliedToDocumentMinor: bigint("applied_to_document_minor", { mode: "bigint" }),
  status: text("status").notNull().default("DRAFT"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const paymentsTable = billingSchema.table("payments", {
  id: uuid("id").defaultRandom().primaryKey(),
  paymentNumber: varchar("payment_number", { length: 32 }).notNull().unique(),
  goodsReceiptId: uuid("goods_receipt_id").notNull(),
  goodsReceiptNumber: varchar("goods_receipt_number", { length: 32 }).notNull(),
  supplierInvoiceNumber: varchar("supplier_invoice_number", { length: 64 }).notNull(),
  goodsReceiptCurrency: text("goods_receipt_currency").notNull(),
  supplierId: uuid("supplier_id").notNull(),
  supplierLegalName: varchar("supplier_legal_name", { length: 160 }).notNull(),
  supplierRif: varchar("supplier_rif", { length: 12 }).notNull(),
  documentDate: date("document_date", { mode: "string" }).notNull(),
  currency: text("currency").notNull(),
  amountMinor: bigint("amount_minor", { mode: "bigint" }).notNull(),
  appliedToDocumentMinor: bigint("applied_to_document_minor", { mode: "bigint" }),
  status: text("status").notNull().default("DRAFT"),
  exchangeRateId: uuid("exchange_rate_id"),
  frozenRateScaled: bigint("frozen_rate_scaled", { mode: "bigint" }),
  frozenRateDate: date("frozen_rate_date", { mode: "string" }),
  notes: text("notes"),
  issuedAt: timestamp("issued_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type ReceiptRow = typeof receiptsTable.$inferSelect;
export type PaymentRow = typeof paymentsTable.$inferSelect;
