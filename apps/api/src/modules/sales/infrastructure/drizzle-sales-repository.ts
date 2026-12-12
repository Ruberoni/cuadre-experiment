import type { DocumentCurrency, DocumentStatus, IvaRate, UnitOfMeasure } from "@cuadre/contracts";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { SalesRepository } from "../application/sales-repository.ts";
import {
  formatInvoiceNumber,
  type Invoice,
  type InvoiceLine,
  type SalesOrder,
  type SalesOrderLine,
} from "../domain/sales.ts";
import {
  type InvoiceLineRow,
  type InvoiceRow,
  invoiceLinesTable,
  invoiceNumberCounterTable,
  invoicesTable,
  type SalesOrderLineRow,
  type SalesOrderRow,
  salesOrderLinesTable,
  salesOrdersTable,
} from "./sales.table.ts";

function soLineToDomain(row: SalesOrderLineRow): SalesOrderLine {
  return {
    id: row.id,
    lineNumber: row.lineNumber,
    productId: row.productId,
    productSku: row.productSku,
    productName: row.productName,
    unitOfMeasure: row.unitOfMeasure as UnitOfMeasure,
    ivaRate: row.ivaRate as IvaRate,
    quantityMilli: row.quantityMilli,
    unitPriceUsdMinor: row.unitPriceUsdMinor,
    lineSubtotalUsdMinor: row.lineSubtotalUsdMinor,
  };
}

function soToDomain(row: SalesOrderRow, lines: readonly SalesOrderLineRow[]): SalesOrder {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    customerId: row.customerId,
    customerLegalName: row.customerLegalName,
    customerRif: row.customerRif,
    currency: "USD",
    documentDate: row.documentDate,
    status: row.status as DocumentStatus,
    invoicedByInvoiceId: row.invoicedByInvoiceId,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    subtotalUsdMinor: row.subtotalUsdMinor,
    baseGeneralUsdMinor: row.baseGeneralUsdMinor,
    ivaGeneralUsdMinor: row.ivaGeneralUsdMinor,
    baseReducedUsdMinor: row.baseReducedUsdMinor,
    ivaReducedUsdMinor: row.ivaReducedUsdMinor,
    baseExemptUsdMinor: row.baseExemptUsdMinor,
    ivaTotalUsdMinor: row.ivaTotalUsdMinor,
    totalUsdMinor: row.totalUsdMinor,
    notes: row.notes,
    lines: lines.map(soLineToDomain),
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function invoiceLineToDomain(row: InvoiceLineRow): InvoiceLine {
  return {
    id: row.id,
    salesOrderLineId: row.salesOrderLineId,
    lineNumber: row.lineNumber,
    productId: row.productId,
    productSku: row.productSku,
    productName: row.productName,
    unitOfMeasure: row.unitOfMeasure as UnitOfMeasure,
    ivaRate: row.ivaRate as IvaRate,
    quantityMilli: row.quantityMilli,
    unitPriceUsdMinor: row.unitPriceUsdMinor,
    unitPriceMinor: row.unitPriceMinor,
    lineSubtotalMinor: row.lineSubtotalMinor,
  };
}

function invoiceToDomain(row: InvoiceRow, lines: readonly InvoiceLineRow[]): Invoice {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    salesOrderId: row.salesOrderId,
    salesOrderNumber: row.salesOrderNumber,
    customerId: row.customerId,
    customerLegalName: row.customerLegalName,
    customerRif: row.customerRif,
    customerAddress: row.customerAddress,
    companyLegalName: row.companyLegalName,
    companyRif: row.companyRif,
    companyAddress: row.companyAddress,
    currency: row.currency as DocumentCurrency,
    documentDate: row.documentDate,
    status: row.status as DocumentStatus,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    subtotalMinor: row.subtotalMinor,
    baseGeneralMinor: row.baseGeneralMinor,
    ivaGeneralMinor: row.ivaGeneralMinor,
    baseReducedMinor: row.baseReducedMinor,
    ivaReducedMinor: row.ivaReducedMinor,
    baseExemptMinor: row.baseExemptMinor,
    ivaTotalMinor: row.ivaTotalMinor,
    totalMinor: row.totalMinor,
    vesEquivalentSubtotalMinor: row.vesEquivalentSubtotalMinor,
    vesEquivalentIvaTotalMinor: row.vesEquivalentIvaTotalMinor,
    vesEquivalentTotalMinor: row.vesEquivalentTotalMinor,
    outstandingBalanceMinor: row.outstandingBalanceMinor,
    notes: row.notes,
    lines: lines.map(invoiceLineToDomain),
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function nextSalesOrderNumber(db: DbExecutor): Promise<string> {
  const res = await db.execute<{ nextval: string }>(
    sql.raw("SELECT nextval('sales.sales_order_number_seq') AS nextval"),
  );
  const val = Number(res.rows[0]?.nextval ?? 1);
  return `PED-${String(val).padStart(6, "0")}`;
}

export function createDrizzleSalesRepository(db: DbExecutor): SalesRepository {
  return {
    async listSalesOrders() {
      const headers = await db
        .select()
        .from(salesOrdersTable)
        .orderBy(desc(salesOrdersTable.documentDate), desc(salesOrdersTable.createdAt));

      if (headers.length === 0) return [];

      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(salesOrderLinesTable)
        .where(inArray(salesOrderLinesTable.salesOrderId, ids))
        .orderBy(asc(salesOrderLinesTable.lineNumber));

      const linesBySoId = new Map<string, SalesOrderLineRow[]>();
      for (const line of allLines) {
        const list = linesBySoId.get(line.salesOrderId) ?? [];
        list.push(line);
        linesBySoId.set(line.salesOrderId, list);
      }

      return headers.map((h) => soToDomain(h, linesBySoId.get(h.id) ?? []));
    },

    async findSalesOrderById(id, options) {
      const baseQuery = db
        .select()
        .from(salesOrdersTable)
        .where(eq(salesOrdersTable.id, id))
        .limit(1);
      const headers = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const header = headers[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(salesOrderLinesTable)
        .where(eq(salesOrderLinesTable.salesOrderId, header.id))
        .orderBy(asc(salesOrderLinesTable.lineNumber));

      return soToDomain(header, lines);
    },

    async createSalesOrder(input) {
      const orderNumber = await nextSalesOrderNumber(db);
      const insertedHeaders = await db
        .insert(salesOrdersTable)
        .values({
          orderNumber,
          customerId: input.customerId,
          customerLegalName: input.customerLegalName,
          customerRif: input.customerRif,
          currency: "USD",
          documentDate: input.documentDate,
          status: "DRAFT",
          subtotalUsdMinor: input.totals.subtotalMinor,
          baseGeneralUsdMinor: input.totals.baseGeneralMinor,
          ivaGeneralUsdMinor: input.totals.ivaGeneralMinor,
          baseReducedUsdMinor: input.totals.baseReducedMinor,
          ivaReducedUsdMinor: input.totals.ivaReducedMinor,
          baseExemptUsdMinor: input.totals.baseExemptMinor,
          ivaTotalUsdMinor: input.totals.ivaTotalMinor,
          totalUsdMinor: input.totals.totalMinor,
          notes: input.notes,
        })
        .returning();

      const header = insertedHeaders[0];
      if (!header) throw new Error("Failed to insert sales order");

      const insertedLines = await db
        .insert(salesOrderLinesTable)
        .values(
          input.lines.map((l) => ({
            salesOrderId: header.id,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            lineSubtotalUsdMinor: l.lineSubtotalUsdMinor,
          })),
        )
        .returning();

      return soToDomain(header, insertedLines);
    },

    async updateSalesOrder(id, input) {
      const updatedHeaders = await db
        .update(salesOrdersTable)
        .set({
          customerId: input.customerId,
          customerLegalName: input.customerLegalName,
          customerRif: input.customerRif,
          documentDate: input.documentDate,
          subtotalUsdMinor: input.totals.subtotalMinor,
          baseGeneralUsdMinor: input.totals.baseGeneralMinor,
          ivaGeneralUsdMinor: input.totals.ivaGeneralMinor,
          baseReducedUsdMinor: input.totals.baseReducedMinor,
          ivaReducedUsdMinor: input.totals.ivaReducedMinor,
          baseExemptUsdMinor: input.totals.baseExemptMinor,
          ivaTotalUsdMinor: input.totals.ivaTotalMinor,
          totalUsdMinor: input.totals.totalMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(salesOrdersTable.id, id))
        .returning();

      const header = updatedHeaders[0];
      if (!header) return null;

      await db.delete(salesOrderLinesTable).where(eq(salesOrderLinesTable.salesOrderId, id));

      const insertedLines = await db
        .insert(salesOrderLinesTable)
        .values(
          input.lines.map((l) => ({
            salesOrderId: header.id,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            lineSubtotalUsdMinor: l.lineSubtotalUsdMinor,
          })),
        )
        .returning();

      return soToDomain(header, insertedLines);
    },

    async deleteSalesOrder(id) {
      const deleted = await db
        .delete(salesOrdersTable)
        .where(eq(salesOrdersTable.id, id))
        .returning({ id: salesOrdersTable.id });
      return deleted.length > 0;
    },

    async markSalesOrderIssued(id, frozen) {
      const rows = await db
        .update(salesOrdersTable)
        .set({
          status: "ISSUED",
          exchangeRateId: frozen.exchangeRateId,
          frozenRateScaled: frozen.frozenRateScaled,
          frozenRateDate: frozen.frozenRateDate,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(salesOrdersTable.id, id))
        .returning();
      const header = rows[0];
      if (!header) throw new Error("Failed to mark sales order issued");

      const lines = await db
        .select()
        .from(salesOrderLinesTable)
        .where(eq(salesOrderLinesTable.salesOrderId, id))
        .orderBy(asc(salesOrderLinesTable.lineNumber));

      return soToDomain(header, lines);
    },

    async markSalesOrderInvoiced(id, invoiceId) {
      await db
        .update(salesOrdersTable)
        .set({
          invoicedByInvoiceId: invoiceId,
          updatedAt: new Date(),
        })
        .where(eq(salesOrdersTable.id, id));
    },

    // Invoices

    async listInvoices() {
      const headers = await db
        .select()
        .from(invoicesTable)
        .orderBy(desc(invoicesTable.documentDate), desc(invoicesTable.createdAt));

      if (headers.length === 0) return [];

      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(invoiceLinesTable)
        .where(inArray(invoiceLinesTable.invoiceId, ids))
        .orderBy(asc(invoiceLinesTable.lineNumber));

      const linesByInvId = new Map<string, InvoiceLineRow[]>();
      for (const line of allLines) {
        const list = linesByInvId.get(line.invoiceId) ?? [];
        list.push(line);
        linesByInvId.set(line.invoiceId, list);
      }

      return headers.map((h) => invoiceToDomain(h, linesByInvId.get(h.id) ?? []));
    },

    async listIssuedInvoices() {
      const headers = await db
        .select()
        .from(invoicesTable)
        .where(eq(invoicesTable.status, "ISSUED"))
        .orderBy(desc(invoicesTable.documentDate), desc(invoicesTable.invoiceNumber));

      if (headers.length === 0) return [];

      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(invoiceLinesTable)
        .where(inArray(invoiceLinesTable.invoiceId, ids))
        .orderBy(asc(invoiceLinesTable.lineNumber));

      const linesByInvId = new Map<string, InvoiceLineRow[]>();
      for (const line of allLines) {
        const list = linesByInvId.get(line.invoiceId) ?? [];
        list.push(line);
        linesByInvId.set(line.invoiceId, list);
      }

      return headers.map((h) => invoiceToDomain(h, linesByInvId.get(h.id) ?? []));
    },

    async findInvoiceById(id, options) {
      const baseQuery = db.select().from(invoicesTable).where(eq(invoicesTable.id, id)).limit(1);
      const headers = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const header = headers[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(invoiceLinesTable)
        .where(eq(invoiceLinesTable.invoiceId, header.id))
        .orderBy(asc(invoiceLinesTable.lineNumber));

      return invoiceToDomain(header, lines);
    },

    async findInvoiceBySalesOrderId(salesOrderId) {
      const headers = await db
        .select()
        .from(invoicesTable)
        .where(eq(invoicesTable.salesOrderId, salesOrderId))
        .limit(1);
      const header = headers[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(invoiceLinesTable)
        .where(eq(invoiceLinesTable.invoiceId, header.id))
        .orderBy(asc(invoiceLinesTable.lineNumber));

      return invoiceToDomain(header, lines);
    },

    async createInvoice(input) {
      const insertedHeaders = await db
        .insert(invoicesTable)
        .values({
          invoiceNumber: null, // Drafts consume NO invoice number (ADR-013)
          salesOrderId: input.salesOrderId,
          salesOrderNumber: input.salesOrderNumber,
          customerId: input.customerId,
          customerLegalName: input.customerLegalName,
          customerRif: input.customerRif,
          customerAddress: input.customerAddress,
          companyLegalName: input.companyLegalName,
          companyRif: input.companyRif,
          companyAddress: input.companyAddress,
          currency: input.currency,
          documentDate: input.documentDate,
          status: "DRAFT",
          subtotalMinor: input.totals.subtotalMinor,
          baseGeneralMinor: input.totals.baseGeneralMinor,
          ivaGeneralMinor: input.totals.ivaGeneralMinor,
          baseReducedMinor: input.totals.baseReducedMinor,
          ivaReducedMinor: input.totals.ivaReducedMinor,
          baseExemptMinor: input.totals.baseExemptMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          vesEquivalentSubtotalMinor: input.vesEquivalent.vesEquivalentSubtotalMinor,
          vesEquivalentIvaTotalMinor: input.vesEquivalent.vesEquivalentIvaTotalMinor,
          vesEquivalentTotalMinor: input.vesEquivalent.vesEquivalentTotalMinor,
          outstandingBalanceMinor: 0n,
          notes: input.notes,
        })
        .returning();

      const header = insertedHeaders[0];
      if (!header) throw new Error("Failed to insert invoice");

      const insertedLines = await db
        .insert(invoiceLinesTable)
        .values(
          input.lines.map((l) => ({
            invoiceId: header.id,
            salesOrderLineId: l.salesOrderLineId,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            unitPriceMinor: l.unitPriceMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return invoiceToDomain(header, insertedLines);
    },

    async updateInvoice(id, input) {
      const updatedHeaders = await db
        .update(invoicesTable)
        .set({
          currency: input.currency,
          documentDate: input.documentDate,
          subtotalMinor: input.totals.subtotalMinor,
          baseGeneralMinor: input.totals.baseGeneralMinor,
          ivaGeneralMinor: input.totals.ivaGeneralMinor,
          baseReducedMinor: input.totals.baseReducedMinor,
          ivaReducedMinor: input.totals.ivaReducedMinor,
          baseExemptMinor: input.totals.baseExemptMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          vesEquivalentSubtotalMinor: input.vesEquivalent.vesEquivalentSubtotalMinor,
          vesEquivalentIvaTotalMinor: input.vesEquivalent.vesEquivalentIvaTotalMinor,
          vesEquivalentTotalMinor: input.vesEquivalent.vesEquivalentTotalMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(invoicesTable.id, id))
        .returning();

      const header = updatedHeaders[0];
      if (!header) return null;

      await db.delete(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, id));

      const insertedLines = await db
        .insert(invoiceLinesTable)
        .values(
          input.lines.map((l) => ({
            invoiceId: header.id,
            salesOrderLineId: l.salesOrderLineId,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            unitPriceMinor: l.unitPriceMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return invoiceToDomain(header, insertedLines);
    },

    async deleteInvoice(id) {
      const deleted = await db
        .delete(invoicesTable)
        .where(eq(invoicesTable.id, id))
        .returning({ id: invoicesTable.id });
      return deleted.length > 0;
    },

    async nextGaplessInvoiceNumber() {
      await db
        .insert(invoiceNumberCounterTable)
        .values({ id: 1, lastNumber: 0n })
        .onConflictDoNothing();

      const rows = await db
        .update(invoiceNumberCounterTable)
        .set({ lastNumber: sql`${invoiceNumberCounterTable.lastNumber} + 1` })
        .where(eq(invoiceNumberCounterTable.id, 1))
        .returning({ lastNumber: invoiceNumberCounterTable.lastNumber });

      const nextVal = rows[0]?.lastNumber;
      if (nextVal === undefined) {
        throw new Error("Failed to allocate gapless invoice number");
      }
      return formatInvoiceNumber(nextVal);
    },

    async markInvoiceIssued(id, input) {
      const updatedHeaders = await db
        .update(invoicesTable)
        .set({
          invoiceNumber: input.invoiceNumber,
          customerLegalName: input.customerLegalName,
          customerRif: input.customerRif,
          customerAddress: input.customerAddress,
          companyLegalName: input.companyLegalName,
          companyRif: input.companyRif,
          companyAddress: input.companyAddress,
          status: "ISSUED",
          exchangeRateId: input.exchangeRateId,
          frozenRateScaled: input.frozenRateScaled,
          frozenRateDate: input.frozenRateDate,
          subtotalMinor: input.totals.subtotalMinor,
          baseGeneralMinor: input.totals.baseGeneralMinor,
          ivaGeneralMinor: input.totals.ivaGeneralMinor,
          baseReducedMinor: input.totals.baseReducedMinor,
          ivaReducedMinor: input.totals.ivaReducedMinor,
          baseExemptMinor: input.totals.baseExemptMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          vesEquivalentSubtotalMinor: input.vesEquivalent.vesEquivalentSubtotalMinor,
          vesEquivalentIvaTotalMinor: input.vesEquivalent.vesEquivalentIvaTotalMinor,
          vesEquivalentTotalMinor: input.vesEquivalent.vesEquivalentTotalMinor,
          outstandingBalanceMinor: input.outstandingBalanceMinor,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(invoicesTable.id, id))
        .returning();

      const header = updatedHeaders[0];
      if (!header) throw new Error("Failed to mark invoice issued");

      await db.delete(invoiceLinesTable).where(eq(invoiceLinesTable.invoiceId, id));

      const insertedLines = await db
        .insert(invoiceLinesTable)
        .values(
          input.lines.map((l) => ({
            invoiceId: header.id,
            salesOrderLineId: l.salesOrderLineId,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            unitPriceMinor: l.unitPriceMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return invoiceToDomain(header, insertedLines);
    },

    async updateInvoiceOutstandingBalance(id, nextOutstandingBalanceMinor) {
      await db
        .update(invoicesTable)
        .set({
          outstandingBalanceMinor: nextOutstandingBalanceMinor,
          updatedAt: new Date(),
        })
        .where(eq(invoicesTable.id, id));
    },
  };
}
