import type { DocumentCurrency } from "@cuadre/contracts";
import type {
  DocumentTotals,
  GoodsReceipt,
  PurchaseOrder,
  ValidatedGrLine,
  ValidatedPoLine,
} from "../domain/purchasing.ts";

export type CreatePurchaseOrderRecord = {
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly notes: string | null;
  readonly lines: readonly ValidatedPoLine[];
  readonly totals: DocumentTotals;
};

export type CreateGoodsReceiptRecord = {
  readonly purchaseOrderId: string;
  readonly purchaseOrderNumber: string;
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly supplierInvoiceNumber: string;
  readonly controlNumber: string;
  readonly notes: string | null;
  readonly lines: readonly ValidatedGrLine[];
  readonly totals: DocumentTotals;
};

export type UpdateGoodsReceiptRecord = {
  readonly documentDate: string;
  readonly supplierInvoiceNumber: string;
  readonly controlNumber: string;
  readonly notes: string | null;
  readonly lines: readonly ValidatedGrLine[];
  readonly totals: DocumentTotals;
};

export interface PurchasingRepository {
  listPurchaseOrders(): Promise<readonly PurchaseOrder[]>;
  findPurchaseOrderById(
    id: string,
    options?: { forUpdate?: boolean },
  ): Promise<PurchaseOrder | null>;
  createPurchaseOrder(input: CreatePurchaseOrderRecord): Promise<PurchaseOrder>;
  updatePurchaseOrder(id: string, input: CreatePurchaseOrderRecord): Promise<PurchaseOrder | null>;
  deletePurchaseOrder(id: string): Promise<boolean>;
  markPurchaseOrderIssued(
    id: string,
    frozen: { exchangeRateId: string; frozenRateScaled: bigint; frozenRateDate: string },
  ): Promise<PurchaseOrder>;
  closePurchaseOrder(id: string, goodsReceiptId: string): Promise<void>;

  listGoodsReceipts(): Promise<readonly GoodsReceipt[]>;
  findGoodsReceiptById(id: string, options?: { forUpdate?: boolean }): Promise<GoodsReceipt | null>;
  findGoodsReceiptByPurchaseOrderId(purchaseOrderId: string): Promise<GoodsReceipt | null>;
  createGoodsReceipt(input: CreateGoodsReceiptRecord): Promise<GoodsReceipt>;
  updateGoodsReceipt(id: string, input: UpdateGoodsReceiptRecord): Promise<GoodsReceipt | null>;
  deleteGoodsReceipt(id: string): Promise<boolean>;
  markGoodsReceiptIssued(
    id: string,
    frozen: { exchangeRateId: string; frozenRateScaled: bigint; frozenRateDate: string },
    outstandingBalanceMinor: bigint,
  ): Promise<GoodsReceipt>;
  listIssuedGoodsReceipts(): Promise<readonly GoodsReceipt[]>;
  updateGoodsReceiptOutstandingBalance(
    id: string,
    nextOutstandingBalanceMinor: bigint,
  ): Promise<void>;
}
