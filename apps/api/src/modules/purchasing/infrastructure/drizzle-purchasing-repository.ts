import type { DocumentCurrency, DocumentStatus, IvaRate, UnitOfMeasure } from "@cuadre/contracts";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { PurchasingRepository } from "../application/purchasing-repository.ts";
import type {
  GoodsReceipt,
  GoodsReceiptLine,
  PurchaseOrder,
  PurchaseOrderLine,
} from "../domain/purchasing.ts";
import {
  type GoodsReceiptLineRow,
  type GoodsReceiptRow,
  goodsReceiptLinesTable,
  goodsReceiptsTable,
  type PurchaseOrderLineRow,
  type PurchaseOrderRow,
  purchaseOrderLinesTable,
  purchaseOrdersTable,
} from "./purchasing.table.ts";

function poLineToDomain(row: PurchaseOrderLineRow): PurchaseOrderLine {
  return {
    id: row.id,
    lineNumber: row.lineNumber,
    productId: row.productId,
    productSku: row.productSku,
    productName: row.productName,
    unitOfMeasure: row.unitOfMeasure as UnitOfMeasure,
    ivaRate: row.ivaRate as IvaRate,
    quantityMilli: row.quantityMilli,
    unitCostMinor: row.unitCostMinor,
    lineSubtotalMinor: row.lineSubtotalMinor,
  };
}

function poToDomain(row: PurchaseOrderRow, lines: readonly PurchaseOrderLineRow[]): PurchaseOrder {
  return {
    id: row.id,
    orderNumber: row.orderNumber,
    supplierId: row.supplierId,
    supplierLegalName: row.supplierLegalName,
    supplierRif: row.supplierRif,
    currency: row.currency as DocumentCurrency,
    documentDate: row.documentDate,
    status: row.status as DocumentStatus,
    closedByGoodsReceiptId: row.closedByGoodsReceiptId,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    subtotalMinor: row.subtotalMinor,
    ivaTotalMinor: row.ivaTotalMinor,
    totalMinor: row.totalMinor,
    notes: row.notes,
    lines: lines.map(poLineToDomain),
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function grLineToDomain(row: GoodsReceiptLineRow): GoodsReceiptLine {
  return {
    id: row.id,
    purchaseOrderLineId: row.purchaseOrderLineId,
    lineNumber: row.lineNumber,
    productId: row.productId,
    productSku: row.productSku,
    productName: row.productName,
    unitOfMeasure: row.unitOfMeasure as UnitOfMeasure,
    ivaRate: row.ivaRate as IvaRate,
    orderedQuantityMilli: row.orderedQuantityMilli,
    receivedQuantityMilli: row.receivedQuantityMilli,
    unitCostMinor: row.unitCostMinor,
    lineSubtotalMinor: row.lineSubtotalMinor,
  };
}

function grToDomain(row: GoodsReceiptRow, lines: readonly GoodsReceiptLineRow[]): GoodsReceipt {
  return {
    id: row.id,
    receiptNumber: row.receiptNumber,
    purchaseOrderId: row.purchaseOrderId,
    purchaseOrderNumber: row.purchaseOrderNumber,
    supplierId: row.supplierId,
    supplierLegalName: row.supplierLegalName,
    supplierRif: row.supplierRif,
    currency: row.currency as DocumentCurrency,
    documentDate: row.documentDate,
    supplierInvoiceNumber: row.supplierInvoiceNumber,
    controlNumber: row.controlNumber,
    status: row.status as DocumentStatus,
    exchangeRateId: row.exchangeRateId,
    frozenRateScaled: row.frozenRateScaled,
    frozenRateDate: row.frozenRateDate,
    subtotalMinor: row.subtotalMinor,
    ivaTotalMinor: row.ivaTotalMinor,
    totalMinor: row.totalMinor,
    outstandingBalanceMinor: row.outstandingBalanceMinor,
    notes: row.notes,
    lines: lines.map(grLineToDomain),
    issuedAt: row.issuedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

async function nextFormattedNumber(
  db: DbExecutor,
  sequenceName: "purchasing.purchase_order_number_seq" | "purchasing.goods_receipt_number_seq",
  prefix: "OC" | "RM",
): Promise<string> {
  const res = await db.execute<{ nextval: string }>(
    sql.raw(`SELECT nextval('${sequenceName}') AS nextval`),
  );
  const val = Number(res.rows[0]?.nextval ?? 1);
  return `${prefix}-${String(val).padStart(6, "0")}`;
}

export function createDrizzlePurchasingRepository(db: DbExecutor): PurchasingRepository {
  return {
    async listPurchaseOrders() {
      const headers = await db
        .select()
        .from(purchaseOrdersTable)
        .orderBy(desc(purchaseOrdersTable.createdAt));
      if (headers.length === 0) return [];

      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(purchaseOrderLinesTable)
        .where(inArray(purchaseOrderLinesTable.purchaseOrderId, ids))
        .orderBy(asc(purchaseOrderLinesTable.lineNumber));

      const linesByPo = new Map<string, PurchaseOrderLineRow[]>();
      for (const line of allLines) {
        const list = linesByPo.get(line.purchaseOrderId);
        if (list) list.push(line);
        else linesByPo.set(line.purchaseOrderId, [line]);
      }

      return headers.map((h) => poToDomain(h, linesByPo.get(h.id) ?? []));
    },

    async findPurchaseOrderById(id, options) {
      const baseQuery = db
        .select()
        .from(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, id))
        .limit(1);
      const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const header = rows[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(purchaseOrderLinesTable)
        .where(eq(purchaseOrderLinesTable.purchaseOrderId, id))
        .orderBy(asc(purchaseOrderLinesTable.lineNumber));
      return poToDomain(header, lines);
    },

    async createPurchaseOrder(input) {
      const orderNumber = await nextFormattedNumber(
        db,
        "purchasing.purchase_order_number_seq",
        "OC",
      );
      const insertedHeaders = await db
        .insert(purchaseOrdersTable)
        .values({
          orderNumber,
          supplierId: input.supplierId,
          supplierLegalName: input.supplierLegalName,
          supplierRif: input.supplierRif,
          currency: input.currency,
          documentDate: input.documentDate,
          status: "DRAFT",
          subtotalMinor: input.totals.subtotalMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          notes: input.notes,
        })
        .returning();
      const header = insertedHeaders[0];
      if (!header) throw new Error("Failed to insert purchase order");

      const insertedLines = await db
        .insert(purchaseOrderLinesTable)
        .values(
          input.lines.map((l) => ({
            purchaseOrderId: header.id,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitCostMinor: l.unitCostMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return poToDomain(header, insertedLines);
    },

    async updatePurchaseOrder(id, input) {
      const updatedHeaders = await db
        .update(purchaseOrdersTable)
        .set({
          supplierId: input.supplierId,
          supplierLegalName: input.supplierLegalName,
          supplierRif: input.supplierRif,
          currency: input.currency,
          documentDate: input.documentDate,
          subtotalMinor: input.totals.subtotalMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrdersTable.id, id))
        .returning();
      const header = updatedHeaders[0];
      if (!header) return null;

      await db
        .delete(purchaseOrderLinesTable)
        .where(eq(purchaseOrderLinesTable.purchaseOrderId, id));

      const insertedLines = await db
        .insert(purchaseOrderLinesTable)
        .values(
          input.lines.map((l) => ({
            purchaseOrderId: header.id,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitCostMinor: l.unitCostMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return poToDomain(header, insertedLines);
    },

    async deletePurchaseOrder(id) {
      const deleted = await db
        .delete(purchaseOrdersTable)
        .where(eq(purchaseOrdersTable.id, id))
        .returning({ id: purchaseOrdersTable.id });
      return deleted.length > 0;
    },

    async markPurchaseOrderIssued(id, frozen) {
      const rows = await db
        .update(purchaseOrdersTable)
        .set({
          status: "ISSUED",
          exchangeRateId: frozen.exchangeRateId,
          frozenRateScaled: frozen.frozenRateScaled,
          frozenRateDate: frozen.frozenRateDate,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrdersTable.id, id))
        .returning();
      const header = rows[0];
      if (!header) throw new Error("Failed to mark purchase order issued");

      const lines = await db
        .select()
        .from(purchaseOrderLinesTable)
        .where(eq(purchaseOrderLinesTable.purchaseOrderId, id))
        .orderBy(asc(purchaseOrderLinesTable.lineNumber));
      return poToDomain(header, lines);
    },

    async closePurchaseOrder(id, goodsReceiptId) {
      await db
        .update(purchaseOrdersTable)
        .set({
          closedByGoodsReceiptId: goodsReceiptId,
          updatedAt: new Date(),
        })
        .where(eq(purchaseOrdersTable.id, id));
    },

    async listGoodsReceipts() {
      const headers = await db
        .select()
        .from(goodsReceiptsTable)
        .orderBy(desc(goodsReceiptsTable.createdAt));
      if (headers.length === 0) return [];

      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(goodsReceiptLinesTable)
        .where(inArray(goodsReceiptLinesTable.goodsReceiptId, ids))
        .orderBy(asc(goodsReceiptLinesTable.lineNumber));

      const linesByGr = new Map<string, GoodsReceiptLineRow[]>();
      for (const line of allLines) {
        const list = linesByGr.get(line.goodsReceiptId);
        if (list) list.push(line);
        else linesByGr.set(line.goodsReceiptId, [line]);
      }

      return headers.map((h) => grToDomain(h, linesByGr.get(h.id) ?? []));
    },

    async findGoodsReceiptById(id, options) {
      const baseQuery = db
        .select()
        .from(goodsReceiptsTable)
        .where(eq(goodsReceiptsTable.id, id))
        .limit(1);
      const rows = options?.forUpdate ? await baseQuery.for("update") : await baseQuery;
      const header = rows[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(goodsReceiptLinesTable)
        .where(eq(goodsReceiptLinesTable.goodsReceiptId, id))
        .orderBy(asc(goodsReceiptLinesTable.lineNumber));
      return grToDomain(header, lines);
    },

    async findGoodsReceiptByPurchaseOrderId(purchaseOrderId) {
      const rows = await db
        .select()
        .from(goodsReceiptsTable)
        .where(eq(goodsReceiptsTable.purchaseOrderId, purchaseOrderId))
        .limit(1);
      const header = rows[0];
      if (!header) return null;

      const lines = await db
        .select()
        .from(goodsReceiptLinesTable)
        .where(eq(goodsReceiptLinesTable.goodsReceiptId, header.id))
        .orderBy(asc(goodsReceiptLinesTable.lineNumber));
      return grToDomain(header, lines);
    },

    async createGoodsReceipt(input) {
      const receiptNumber = await nextFormattedNumber(
        db,
        "purchasing.goods_receipt_number_seq",
        "RM",
      );
      const insertedHeaders = await db
        .insert(goodsReceiptsTable)
        .values({
          receiptNumber,
          purchaseOrderId: input.purchaseOrderId,
          purchaseOrderNumber: input.purchaseOrderNumber,
          supplierId: input.supplierId,
          supplierLegalName: input.supplierLegalName,
          supplierRif: input.supplierRif,
          currency: input.currency,
          documentDate: input.documentDate,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          controlNumber: input.controlNumber,
          status: "DRAFT",
          subtotalMinor: input.totals.subtotalMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          outstandingBalanceMinor: 0n,
          notes: input.notes,
        })
        .returning();
      const header = insertedHeaders[0];
      if (!header) throw new Error("Failed to insert goods receipt");

      const insertedLines = await db
        .insert(goodsReceiptLinesTable)
        .values(
          input.lines.map((l) => ({
            goodsReceiptId: header.id,
            purchaseOrderLineId: l.purchaseOrderLineId,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            orderedQuantityMilli: l.orderedQuantityMilli,
            receivedQuantityMilli: l.receivedQuantityMilli,
            unitCostMinor: l.unitCostMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return grToDomain(header, insertedLines);
    },

    async updateGoodsReceipt(id, input) {
      const updatedHeaders = await db
        .update(goodsReceiptsTable)
        .set({
          documentDate: input.documentDate,
          supplierInvoiceNumber: input.supplierInvoiceNumber,
          controlNumber: input.controlNumber,
          subtotalMinor: input.totals.subtotalMinor,
          ivaTotalMinor: input.totals.ivaTotalMinor,
          totalMinor: input.totals.totalMinor,
          notes: input.notes,
          updatedAt: new Date(),
        })
        .where(eq(goodsReceiptsTable.id, id))
        .returning();
      const header = updatedHeaders[0];
      if (!header) return null;

      await db.delete(goodsReceiptLinesTable).where(eq(goodsReceiptLinesTable.goodsReceiptId, id));

      const insertedLines = await db
        .insert(goodsReceiptLinesTable)
        .values(
          input.lines.map((l) => ({
            goodsReceiptId: header.id,
            purchaseOrderLineId: l.purchaseOrderLineId,
            lineNumber: l.lineNumber,
            productId: l.productId,
            productSku: l.productSku,
            productName: l.productName,
            unitOfMeasure: l.unitOfMeasure,
            ivaRate: l.ivaRate,
            orderedQuantityMilli: l.orderedQuantityMilli,
            receivedQuantityMilli: l.receivedQuantityMilli,
            unitCostMinor: l.unitCostMinor,
            lineSubtotalMinor: l.lineSubtotalMinor,
          })),
        )
        .returning();

      return grToDomain(header, insertedLines);
    },

    async deleteGoodsReceipt(id) {
      const deleted = await db
        .delete(goodsReceiptsTable)
        .where(eq(goodsReceiptsTable.id, id))
        .returning({ id: goodsReceiptsTable.id });
      return deleted.length > 0;
    },

    async markGoodsReceiptIssued(id, frozen, outstandingBalanceMinor) {
      const rows = await db
        .update(goodsReceiptsTable)
        .set({
          status: "ISSUED",
          exchangeRateId: frozen.exchangeRateId,
          frozenRateScaled: frozen.frozenRateScaled,
          frozenRateDate: frozen.frozenRateDate,
          outstandingBalanceMinor,
          issuedAt: new Date(),
          updatedAt: new Date(),
        })
        .where(eq(goodsReceiptsTable.id, id))
        .returning();
      const header = rows[0];
      if (!header) throw new Error("Failed to mark goods receipt issued");

      const lines = await db
        .select()
        .from(goodsReceiptLinesTable)
        .where(eq(goodsReceiptLinesTable.goodsReceiptId, id))
        .orderBy(asc(goodsReceiptLinesTable.lineNumber));
      return grToDomain(header, lines);
    },

    async listIssuedGoodsReceipts() {
      const headers = await db
        .select()
        .from(goodsReceiptsTable)
        .where(eq(goodsReceiptsTable.status, "ISSUED"))
        .orderBy(desc(goodsReceiptsTable.documentDate), desc(goodsReceiptsTable.createdAt));

      if (headers.length === 0) return [];
      const ids = headers.map((h) => h.id);
      const allLines = await db
        .select()
        .from(goodsReceiptLinesTable)
        .where(inArray(goodsReceiptLinesTable.goodsReceiptId, ids))
        .orderBy(asc(goodsReceiptLinesTable.lineNumber));

      const linesByGrId = new Map<string, GoodsReceiptLineRow[]>();
      for (const line of allLines) {
        const list = linesByGrId.get(line.goodsReceiptId) ?? [];
        list.push(line);
        linesByGrId.set(line.goodsReceiptId, list);
      }

      return headers.map((h) => grToDomain(h, linesByGrId.get(h.id) ?? []));
    },

    async updateGoodsReceiptOutstandingBalance(id, nextOutstandingBalanceMinor) {
      await db
        .update(goodsReceiptsTable)
        .set({
          outstandingBalanceMinor: nextOutstandingBalanceMinor,
          updatedAt: new Date(),
        })
        .where(eq(goodsReceiptsTable.id, id));
    },
  };
}
