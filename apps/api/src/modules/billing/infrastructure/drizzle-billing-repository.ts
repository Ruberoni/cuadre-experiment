import type { DocumentCurrency, DocumentStatus } from "@cuadre/contracts";
import { desc, eq, sql } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { BillingRepository } from "../application/billing-repository.ts";
import type { Payment, Receipt } from "../domain/billing.ts";
import { type PaymentRow, paymentsTable, type ReceiptRow, receiptsTable } from "./billing.table.ts";

function receiptToDomain(row: ReceiptRow): Receipt {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    invoiceId: row.invoiceId,
    invoiceNumber: row.invoiceNumber,
    invoiceCurrency: row.invoiceCurrency as DocumentCurrency,
    customerId: row.customerId,
    customerLegalName: row.customerLegalName,
    customerRif: row.customerRif,
    documentDate: row.documentDate,
    currency: row.currency as DocumentCurrency,
    amountMinor: row.amountMinor,
    igtfRatePercent: row.igtfRatePercent,
    igtfAmountMinor: row.igtfAmountMinor,
    totalChargedMinor: row.totalChargedMinor,
    appliedToDocumentMinor: row.appliedToDocumentMinor,
    status: row.status as DocumentStatus,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    notes: row.notes,
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function paymentToDomain(row: PaymentRow): Payment {
  return {
    id: row.id,
    paymentNumber: row.paymentNumber,
    goodsReceiptId: row.goodsReceiptId,
    goodsReceiptNumber: row.goodsReceiptNumber,
    supplierInvoiceNumber: row.supplierInvoiceNumber,
    goodsReceiptCurrency: row.goodsReceiptCurrency as DocumentCurrency,
    supplierId: row.supplierId,
    supplierLegalName: row.supplierLegalName,
    supplierRif: row.supplierRif,
    documentDate: row.documentDate,
    currency: row.currency as DocumentCurrency,
    amountMinor: row.amountMinor,
    appliedToDocumentMinor: row.appliedToDocumentMinor,
    status: row.status as DocumentStatus,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    notes: row.notes,
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function nextBillingNumber(
  db: DbExecutor,
  sequenceName: "billing.receipt_number_seq" | "billing.payment_number_seq",
  prefix: "COB" | "PAG",
): Promise<string> {
  const res = await db.execute<{ nextval: string }>(
    sql.raw(`SELECT nextval('${sequenceName}') AS nextval`),
  );
  const val = Number(res.rows[0]?.nextval ?? 1);
  return `${prefix}-${String(val).padStart(6, "0")}`;
}

export function createDrizzleBillingRepository(db: DbExecutor): BillingRepository {
  return {
    async listReceipts() {
      const rows = await db
        .select()
        .from(receiptsTable)
        .orderBy(desc(receiptsTable.documentDate), desc(receiptsTable.createdAt));
      return rows.map(receiptToDomain);
    },

    async findReceiptById(id, options) {
      const baseQuery = db.select().from(receiptsTable).where(eq(receiptsTable.id, id)).limit(1);
      const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const row = rows[0];
      return row ? receiptToDomain(row) : null;
    },

    async createReceipt(input) {
      const receiptNumber = await nextBillingNumber(db, "billing.receipt_number_seq", "COB");
      const rows = await db
        .insert(receiptsTable)
        .values({
          receiptNumber,
          invoiceId: input.invoiceId,
          invoiceNumber: input.invoiceNumber,
          invoiceCurrency: input.invoiceCurrency,
          customerId: input.customerId,
          customerLegalName: input.customerLegalName,
          customerRif: input.customerRif,
          documentDate: input.documentDate,
          currency: input.currency,
          amountMinor: input.amountMinor,
          igtfRatePercent: input.igtfRatePercent,
          igtfAmountMinor: input.igtfAmountMinor,
          totalChargedMinor: input.totalChargedMinor,
          appliedToDocumentMinor: input.appliedToDocumentMinor,
          status: "DRAFT",
          notes: input.notes,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error("Failed to insert receipt");
      return receiptToDomain(row);
    },

    async updateReceipt(id, input) {
      const rows = await db
        .update(receiptsTable)
        .set({
          documentDate: input.documentDate,
          currency: input.currency,
          amountMinor: input.amountMinor,
          igtfRatePercent: input.igtfRatePercent,
          igtfAmountMinor: input.igtfAmountMinor,
          totalChargedMinor: input.totalChargedMinor,
          appliedToDocumentMinor: input.appliedToDocumentMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(receiptsTable.id, id))
        .returning();
      const row = rows[0];
      return row ? receiptToDomain(row) : null;
    },

    async deleteReceipt(id) {
      const deleted = await db
        .delete(receiptsTable)
        .where(eq(receiptsTable.id, id))
        .returning({ id: receiptsTable.id });
      return deleted.length > 0;
    },

    async markReceiptIssued(id, frozen) {
      const rows = await db
        .update(receiptsTable)
        .set({
          status: "ISSUED",
          exchangeRateId: frozen.exchangeRateId,
          frozenRateScaled: frozen.frozenRateScaled,
          frozenRateDate: frozen.frozenRateDate,
          igtfRatePercent: frozen.igtfRatePercent,
          igtfAmountMinor: frozen.igtfAmountMinor,
          totalChargedMinor: frozen.totalChargedMinor,
          appliedToDocumentMinor: frozen.appliedToDocumentMinor,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(receiptsTable.id, id))
        .returning();
      const row = rows[0];
      if (!row) throw new Error("Failed to mark receipt issued");
      return receiptToDomain(row);
    },

    // Payments

    async listPayments() {
      const rows = await db
        .select()
        .from(paymentsTable)
        .orderBy(desc(paymentsTable.documentDate), desc(paymentsTable.createdAt));
      return rows.map(paymentToDomain);
    },

    async findPaymentById(id, options) {
      const baseQuery = db.select().from(paymentsTable).where(eq(paymentsTable.id, id)).limit(1);
      const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const row = rows[0];
      return row ? paymentToDomain(row) : null;
    },

    async createPayment(input) {
      const paymentNumber = await nextBillingNumber(db, "billing.payment_number_seq", "PAG");
      const rows = await db
        .insert(paymentsTable)
        .values({
          paymentNumber,
          goodsReceiptId: input.goodsReceiptId,
          goodsReceiptNumber: input.goodsReceiptNumber,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          goodsReceiptCurrency: input.goodsReceiptCurrency,
          supplierId: input.supplierId,
          supplierLegalName: input.supplierLegalName,
          supplierRif: input.supplierRif,
          documentDate: input.documentDate,
          currency: input.currency,
          amountMinor: input.amountMinor,
          appliedToDocumentMinor: input.appliedToDocumentMinor,
          status: "DRAFT",
          notes: input.notes,
        })
        .returning();
      const row = rows[0];
      if (!row) throw new Error("Failed to insert payment");
      return paymentToDomain(row);
    },

    async updatePayment(id, input) {
      const rows = await db
        .update(paymentsTable)
        .set({
          documentDate: input.documentDate,
          currency: input.currency,
          amountMinor: input.amountMinor,
          appliedToDocumentMinor: input.appliedToDocumentMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(paymentsTable.id, id))
        .returning();
      const row = rows[0];
      return row ? paymentToDomain(row) : null;
    },

    async deletePayment(id) {
      const deleted = await db
        .delete(paymentsTable)
        .where(eq(paymentsTable.id, id))
        .returning({ id: paymentsTable.id });
      return deleted.length > 0;
    },

    async markPaymentIssued(id, frozen) {
      const rows = await db
        .update(paymentsTable)
        .set({
          status: "ISSUED",
          exchangeRateId: frozen.exchangeRateId,
          frozenRateScaled: frozen.frozenRateScaled,
          frozenRateDate: frozen.frozenRateDate,
          appliedToDocumentMinor: frozen.appliedToDocumentMinor,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(paymentsTable.id, id))
        .returning();
      const row = rows[0];
      if (!row) throw new Error("Failed to mark payment issued");
      return paymentToDomain(row);
    },
  };
}
