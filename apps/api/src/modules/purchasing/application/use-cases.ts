import type {
  CreateGoodsReceiptRequest,
  CreatePurchaseOrderRequest,
  UpdateGoodsReceiptRequest,
  UpdatePurchaseOrderRequest,
} from "@cuadre/contracts";
import {
  err,
  invalid,
  ok,
  type Result,
  todayVenezuelaIsoDate,
  type ValidationFailure,
} from "@cuadre/shared-kernel";
import type { Database } from "../../../db/client.ts";
import { getProductById } from "../../catalog/index.ts";
import { freezeExchangeRateForDate } from "../../exchange-rates/index.ts";
import { convertLineCostToUsdMinor, recordInboundStock } from "../../inventory/index.ts";
import { getSupplierById } from "../../partners/index.ts";
import {
  type GoodsReceipt,
  type ProductSnapshot,
  type PurchaseOrder,
  validateDocumentDate,
  validateGoodsReceiptLines,
  validatePurchaseOrderLines,
} from "../domain/purchasing.ts";
import { createDrizzlePurchasingRepository } from "../infrastructure/drizzle-purchasing-repository.ts";

async function loadProductSnapshots(
  db: Database,
  productIds: readonly string[],
): Promise<Map<string, ProductSnapshot>> {
  const uniqueIds = [...new Set(productIds)];
  const map = new Map<string, ProductSnapshot>();
  for (const id of uniqueIds) {
    const res = await getProductById(db, id);
    if (res.ok) {
      map.set(id, {
        id: res.value.id,
        sku: res.value.sku,
        name: res.value.name,
        unitOfMeasure: res.value.unitOfMeasure,
        ivaRate: res.value.ivaRate,
      });
    }
  }
  return map;
}

export async function listPurchaseOrders(
  db: Database,
): Promise<Result<readonly PurchaseOrder[], never>> {
  const repo = createDrizzlePurchasingRepository(db);
  return ok(await repo.listPurchaseOrders());
}

export async function getPurchaseOrder(
  db: Database,
  id: string,
): Promise<Result<PurchaseOrder, "PURCHASE_ORDER_NOT_FOUND">> {
  const repo = createDrizzlePurchasingRepository(db);
  const found = await repo.findPurchaseOrderById(id);
  if (!found) return err("PURCHASE_ORDER_NOT_FOUND");
  return ok(found);
}

export async function createPurchaseOrder(
  db: Database,
  input: CreatePurchaseOrderRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<PurchaseOrder, "PARTNER_NOT_FOUND" | "PARTNER_NOT_SUPPLIER" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  const dateCheck = validateDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  const supplierRes = await getSupplierById(db, input.supplierId);
  if (!supplierRes.ok) {
    return supplierRes;
  }

  const productsById = await loadProductSnapshots(
    db,
    input.lines.map((l) => l.productId),
  );
  const linesCheck = validatePurchaseOrderLines(input.lines, productsById);
  if (!linesCheck.ok) {
    return linesCheck;
  }

  const created = await db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    return repo.createPurchaseOrder({
      supplierId: supplierRes.value.id,
      supplierLegalName: supplierRes.value.legalName,
      supplierRif: supplierRes.value.rif,
      currency: input.currency,
      documentDate: dateCheck.value,
      notes: input.notes?.trim() || null,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });
  });

  return ok(created);
}

export async function updatePurchaseOrder(
  db: Database,
  id: string,
  patch: UpdatePurchaseOrderRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<
      PurchaseOrder,
      | "PURCHASE_ORDER_NOT_FOUND"
      | "DOCUMENT_ALREADY_ISSUED"
      | "PARTNER_NOT_FOUND"
      | "PARTNER_NOT_SUPPLIER"
      | "FUTURE_DOCUMENT_DATE"
    >
  | ValidationFailure<string, string>
> {
  const repo = createDrizzlePurchasingRepository(db);
  const existing = await repo.findPurchaseOrderById(id);
  if (!existing) {
    return err("PURCHASE_ORDER_NOT_FOUND");
  }
  if (existing.status !== "DRAFT") {
    return err("DOCUMENT_ALREADY_ISSUED");
  }

  const nextDate = patch.documentDate ?? existing.documentDate;
  const dateCheck = validateDocumentDate(nextDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  const nextSupplierId = patch.supplierId ?? existing.supplierId;
  const supplierRes = await getSupplierById(db, nextSupplierId);
  if (!supplierRes.ok) {
    return supplierRes;
  }

  const nextCurrency = patch.currency ?? existing.currency;
  const rawLines =
    patch.lines ??
    existing.lines.map((l) => ({
      productId: l.productId,
      quantityMilli: Number(l.quantityMilli),
      unitCostMinor: Number(l.unitCostMinor),
    }));

  const productsById = await loadProductSnapshots(
    db,
    rawLines.map((l) => l.productId),
  );
  const linesCheck = validatePurchaseOrderLines(rawLines, productsById);
  if (!linesCheck.ok) {
    return linesCheck;
  }

  const updated = await db.transaction(async (tx) => {
    const txRepo = createDrizzlePurchasingRepository(tx);
    const locked = await txRepo.findPurchaseOrderById(id, { forUpdate: true });
    if (!locked) return err("PURCHASE_ORDER_NOT_FOUND" as const);
    if (locked.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED" as const);

    const saved = await txRepo.updatePurchaseOrder(id, {
      supplierId: supplierRes.value.id,
      supplierLegalName: supplierRes.value.legalName,
      supplierRif: supplierRes.value.rif,
      currency: nextCurrency,
      documentDate: dateCheck.value,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });
    if (!saved) return err("PURCHASE_ORDER_NOT_FOUND" as const);
    return ok(saved);
  });

  return updated;
}

export async function deletePurchaseOrder(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "PURCHASE_ORDER_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const existing = await repo.findPurchaseOrderById(id, { forUpdate: true });
    if (!existing) return err("PURCHASE_ORDER_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deletePurchaseOrder(id);
    return ok({ deleted: true as const });
  });
}

export async function issuePurchaseOrder(
  db: Database,
  id: string,
): Promise<
  Result<
    PurchaseOrder,
    "PURCHASE_ORDER_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "MISSING_EXCHANGE_RATE"
  >
> {
  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const existing = await repo.findPurchaseOrderById(id, { forUpdate: true });
    if (!existing) return err("PURCHASE_ORDER_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const frozenRes = await freezeExchangeRateForDate(tx, existing.documentDate);
    if (!frozenRes.ok) {
      return frozenRes;
    }

    const issued = await repo.markPurchaseOrderIssued(id, {
      exchangeRateId: frozenRes.value.id,
      frozenRateScaled: frozenRes.value.rate.scaled,
      frozenRateDate: frozenRes.value.effectiveDate,
    });

    return ok(issued);
  });
}

// Goods Receipts

export async function listGoodsReceipts(
  db: Database,
): Promise<Result<readonly GoodsReceipt[], never>> {
  const repo = createDrizzlePurchasingRepository(db);
  return ok(await repo.listGoodsReceipts());
}

export async function getGoodsReceipt(
  db: Database,
  id: string,
): Promise<Result<GoodsReceipt, "GOODS_RECEIPT_NOT_FOUND">> {
  const repo = createDrizzlePurchasingRepository(db);
  const found = await repo.findGoodsReceiptById(id);
  if (!found) return err("GOODS_RECEIPT_NOT_FOUND");
  return ok(found);
}

export async function createGoodsReceipt(
  db: Database,
  input: CreateGoodsReceiptRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<
      GoodsReceipt,
      | "PURCHASE_ORDER_NOT_FOUND"
      | "PURCHASE_ORDER_NOT_ISSUED"
      | "PURCHASE_ORDER_ALREADY_RECEIVED"
      | "FUTURE_DOCUMENT_DATE"
    >
  | ValidationFailure<string, string>
> {
  const dateCheck = validateDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  const supplierInvoiceNumber = input.supplierInvoiceNumber.trim();
  const controlNumber = input.controlNumber.trim();
  if (supplierInvoiceNumber.length === 0 || controlNumber.length === 0) {
    const issues = [];
    if (supplierInvoiceNumber.length === 0) {
      issues.push({ field: "supplierInvoiceNumber", code: "REQUIRED" });
    }
    if (controlNumber.length === 0) {
      issues.push({ field: "controlNumber", code: "REQUIRED" });
    }
    return invalid(issues);
  }

  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const po = await repo.findPurchaseOrderById(input.purchaseOrderId, { forUpdate: true });
    if (!po) return err("PURCHASE_ORDER_NOT_FOUND");
    if (po.status !== "ISSUED") return err("PURCHASE_ORDER_NOT_ISSUED");

    const existingGr = await repo.findGoodsReceiptByPurchaseOrderId(po.id);
    if (existingGr || po.closedByGoodsReceiptId) {
      return err("PURCHASE_ORDER_ALREADY_RECEIVED");
    }

    const linesCheck = validateGoodsReceiptLines(input.lines, po.lines);
    if (!linesCheck.ok) {
      return linesCheck;
    }

    const created = await repo.createGoodsReceipt({
      purchaseOrderId: po.id,
      purchaseOrderNumber: po.orderNumber,
      supplierId: po.supplierId,
      supplierLegalName: po.supplierLegalName,
      supplierRif: po.supplierRif,
      currency: po.currency,
      documentDate: dateCheck.value,
      supplierInvoiceNumber,
      controlNumber,
      notes: input.notes?.trim() || null,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });

    return ok(created);
  });
}

export async function updateGoodsReceipt(
  db: Database,
  id: string,
  patch: UpdateGoodsReceiptRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<
      GoodsReceipt,
      "GOODS_RECEIPT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "FUTURE_DOCUMENT_DATE"
    >
  | ValidationFailure<string, string>
> {
  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const existing = await repo.findGoodsReceiptById(id, { forUpdate: true });
    if (!existing) return err("GOODS_RECEIPT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const nextDate = patch.documentDate ?? existing.documentDate;
    const dateCheck = validateDocumentDate(nextDate, today);
    if (!dateCheck.ok) {
      if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
        return err("FUTURE_DOCUMENT_DATE");
      }
      return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
    }

    const supplierInvoiceNumber = (
      patch.supplierInvoiceNumber ?? existing.supplierInvoiceNumber
    ).trim();
    const controlNumber = (patch.controlNumber ?? existing.controlNumber).trim();
    if (supplierInvoiceNumber.length === 0 || controlNumber.length === 0) {
      const issues = [];
      if (supplierInvoiceNumber.length === 0) {
        issues.push({ field: "supplierInvoiceNumber", code: "REQUIRED" });
      }
      if (controlNumber.length === 0) {
        issues.push({ field: "controlNumber", code: "REQUIRED" });
      }
      return invalid(issues);
    }

    const po = await repo.findPurchaseOrderById(existing.purchaseOrderId);
    if (!po) {
      throw new Error(`Orphaned goods receipt ${id} without PO ${existing.purchaseOrderId}`);
    }

    const rawLines =
      patch.lines ??
      existing.lines.map((l) => ({
        purchaseOrderLineId: l.purchaseOrderLineId,
        receivedQuantityMilli: Number(l.receivedQuantityMilli),
        unitCostMinor: Number(l.unitCostMinor),
      }));

    const linesCheck = validateGoodsReceiptLines(rawLines, po.lines);
    if (!linesCheck.ok) {
      return linesCheck;
    }

    const updated = await repo.updateGoodsReceipt(id, {
      documentDate: dateCheck.value,
      supplierInvoiceNumber,
      controlNumber,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });
    if (!updated) return err("GOODS_RECEIPT_NOT_FOUND");
    return ok(updated);
  });
}

export async function deleteGoodsReceipt(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "GOODS_RECEIPT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const existing = await repo.findGoodsReceiptById(id, { forUpdate: true });
    if (!existing) return err("GOODS_RECEIPT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deleteGoodsReceipt(id);
    return ok({ deleted: true as const });
  });
}

/**
 * Issues a Goods Receipt synchronously in ONE DB transaction (ADR-007, ADR-008, ADR-013):
 * 1. Freezes the BCV exchange rate for the goods receipt's DocumentDate.
 * 2. Posts inbound stock movements into Kardex and updates weighted average cost in USD (excluding IVA).
 *    Purchases in VES convert at the goods receipt's frozen rate.
 * 3. Closes the Purchase Order (1:1, no backorder).
 * 4. Opens the payable balance in the document's currency.
 */
export async function issueGoodsReceipt(
  db: Database,
  id: string,
): Promise<
  Result<
    GoodsReceipt,
    | "GOODS_RECEIPT_NOT_FOUND"
    | "DOCUMENT_ALREADY_ISSUED"
    | "PURCHASE_ORDER_NOT_ISSUED"
    | "PURCHASE_ORDER_ALREADY_RECEIVED"
    | "MISSING_EXCHANGE_RATE"
  >
> {
  return db.transaction(async (tx) => {
    const repo = createDrizzlePurchasingRepository(tx);
    const gr = await repo.findGoodsReceiptById(id, { forUpdate: true });
    if (!gr) return err("GOODS_RECEIPT_NOT_FOUND");
    if (gr.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const po = await repo.findPurchaseOrderById(gr.purchaseOrderId, { forUpdate: true });
    if (!po || po.status !== "ISSUED") {
      return err("PURCHASE_ORDER_NOT_ISSUED");
    }
    if (po.closedByGoodsReceiptId) {
      return err("PURCHASE_ORDER_ALREADY_RECEIVED");
    }

    const frozenRes = await freezeExchangeRateForDate(tx, gr.documentDate);
    if (!frozenRes.ok) {
      return frozenRes;
    }

    for (const line of gr.lines) {
      if (line.receivedQuantityMilli <= 0n) {
        continue;
      }

      // ADR-007: cost excludes IVA; VES purchases convert at the goods receipt's frozen rate
      const usdCostRes = convertLineCostToUsdMinor(
        line.lineSubtotalMinor,
        gr.currency,
        frozenRes.value.rate,
      );
      if (!usdCostRes.ok) {
        throw new Error(`Failed to convert line cost to USD: ${usdCostRes.error}`);
      }

      const invRes = await recordInboundStock(tx, {
        productId: line.productId,
        movementDate: gr.documentDate,
        quantityMilli: line.receivedQuantityMilli,
        totalCostUsdMinor: usdCostRes.value,
        sourceType: "GOODS_RECEIPT",
        sourceId: gr.id,
        sourceReference: gr.receiptNumber,
      });
      if (!invRes.ok) {
        throw new Error(`Failed to post inbound stock movement: ${invRes.error}`);
      }
    }

    const issued = await repo.markGoodsReceiptIssued(
      gr.id,
      {
        exchangeRateId: frozenRes.value.id,
        frozenRateScaled: frozenRes.value.rate.scaled,
        frozenRateDate: frozenRes.value.effectiveDate,
      },
      gr.totalMinor,
    );

    await repo.closePurchaseOrder(po.id, gr.id);

    return ok(issued);
  });
}
