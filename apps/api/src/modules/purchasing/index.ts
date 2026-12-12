import type { DocumentCurrency, DocumentStatus } from "@cuadre/contracts";
import { err, ok, type Result } from "@cuadre/shared-kernel";
import type { DbExecutor } from "../../db/client.ts";
import {
  createGoodsReceipt,
  createPurchaseOrder,
  issueGoodsReceipt,
  issuePurchaseOrder,
  listGoodsReceipts,
  listPurchaseOrders,
} from "./application/use-cases.ts";
import { createPurchasingRoutes } from "./http/purchasing.routes.ts";
import { createDrizzlePurchasingRepository } from "./infrastructure/drizzle-purchasing-repository.ts";

export {
  createGoodsReceipt,
  createPurchaseOrder,
  createPurchasingRoutes,
  issueGoodsReceipt,
  issuePurchaseOrder,
  listGoodsReceipts,
  listPurchaseOrders,
};
export type {
  GoodsReceipt,
  GoodsReceiptLine,
  PurchaseOrder,
  PurchaseOrderLine,
} from "./domain/purchasing.ts";

export type GoodsReceiptBillingView = {
  readonly id: string;
  readonly receiptNumber: string;
  readonly supplierInvoiceNumber: string;
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly status: DocumentStatus;
  readonly totalMinor: bigint;
  readonly outstandingBalanceMinor: bigint;
};

export async function getGoodsReceiptForBilling(
  db: DbExecutor,
  id: string,
  options?: { forUpdate?: boolean },
): Promise<Result<GoodsReceiptBillingView, "GOODS_RECEIPT_NOT_FOUND">> {
  const repo = createDrizzlePurchasingRepository(db);
  const gr = await repo.findGoodsReceiptById(id, options);
  if (!gr) {
    return err("GOODS_RECEIPT_NOT_FOUND");
  }
  return ok({
    id: gr.id,
    receiptNumber: gr.receiptNumber,
    supplierInvoiceNumber: gr.supplierInvoiceNumber,
    supplierId: gr.supplierId,
    supplierLegalName: gr.supplierLegalName,
    supplierRif: gr.supplierRif,
    currency: gr.currency,
    documentDate: gr.documentDate,
    status: gr.status,
    totalMinor: gr.totalMinor,
    outstandingBalanceMinor: gr.outstandingBalanceMinor,
  });
}

export async function applyGoodsReceiptBalanceReduction(
  db: DbExecutor,
  id: string,
  appliedAmountMinor: bigint,
): Promise<
  Result<
    { readonly newOutstandingBalanceMinor: bigint },
    "GOODS_RECEIPT_NOT_FOUND" | "GOODS_RECEIPT_NOT_ISSUED" | "OVERPAYMENT" | "ZERO_APPLIED_AMOUNT"
  >
> {
  if (appliedAmountMinor <= 0n) {
    return err("ZERO_APPLIED_AMOUNT");
  }
  const repo = createDrizzlePurchasingRepository(db);
  const gr = await repo.findGoodsReceiptById(id, { forUpdate: true });
  if (!gr) {
    return err("GOODS_RECEIPT_NOT_FOUND");
  }
  if (gr.status !== "ISSUED") {
    return err("GOODS_RECEIPT_NOT_ISSUED");
  }
  if (appliedAmountMinor > gr.outstandingBalanceMinor) {
    return err("OVERPAYMENT");
  }
  const next = gr.outstandingBalanceMinor - appliedAmountMinor;
  await repo.updateGoodsReceiptOutstandingBalance(id, next);
  return ok({ newOutstandingBalanceMinor: next });
}

export async function listIssuedGoodsReceiptsForBilling(
  db: DbExecutor,
): Promise<readonly GoodsReceiptBillingView[]> {
  const repo = createDrizzlePurchasingRepository(db);
  const items = await repo.listIssuedGoodsReceipts();
  return items.map((gr) => ({
    id: gr.id,
    receiptNumber: gr.receiptNumber,
    supplierInvoiceNumber: gr.supplierInvoiceNumber,
    supplierId: gr.supplierId,
    supplierLegalName: gr.supplierLegalName,
    supplierRif: gr.supplierRif,
    currency: gr.currency,
    documentDate: gr.documentDate,
    status: gr.status,
    totalMinor: gr.totalMinor,
    outstandingBalanceMinor: gr.outstandingBalanceMinor,
  }));
}
