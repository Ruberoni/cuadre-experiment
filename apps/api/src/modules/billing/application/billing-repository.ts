import type { DocumentCurrency } from "@cuadre/contracts";
import type { Payment, Receipt } from "../domain/billing.ts";

export type CreateReceiptRecord = {
  readonly invoiceId: string;
  readonly invoiceNumber: string;
  readonly invoiceCurrency: DocumentCurrency;
  readonly customerId: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly documentDate: string;
  readonly currency: DocumentCurrency;
  readonly amountMinor: bigint;
  readonly igtfRatePercent: number;
  readonly igtfAmountMinor: bigint;
  readonly totalChargedMinor: bigint;
  readonly appliedToDocumentMinor: bigint | null;
  readonly notes: string | null;
};

export type UpdateReceiptRecord = {
  readonly documentDate: string;
  readonly currency: DocumentCurrency;
  readonly amountMinor: bigint;
  readonly igtfRatePercent: number;
  readonly igtfAmountMinor: bigint;
  readonly totalChargedMinor: bigint;
  readonly appliedToDocumentMinor: bigint | null;
  readonly notes: string | null;
};

export type CreatePaymentRecord = {
  readonly goodsReceiptId: string;
  readonly goodsReceiptNumber: string;
  readonly supplierInvoiceNumber: string;
  readonly goodsReceiptCurrency: DocumentCurrency;
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly documentDate: string;
  readonly currency: DocumentCurrency;
  readonly amountMinor: bigint;
  readonly appliedToDocumentMinor: bigint | null;
  readonly notes: string | null;
};

export type UpdatePaymentRecord = {
  readonly documentDate: string;
  readonly currency: DocumentCurrency;
  readonly amountMinor: bigint;
  readonly appliedToDocumentMinor: bigint | null;
  readonly notes: string | null;
};

export interface BillingRepository {
  listReceipts(): Promise<readonly Receipt[]>;
  findReceiptById(id: string, options?: { forUpdate?: boolean }): Promise<Receipt | null>;
  createReceipt(input: CreateReceiptRecord): Promise<Receipt>;
  updateReceipt(id: string, input: UpdateReceiptRecord): Promise<Receipt | null>;
  deleteReceipt(id: string): Promise<boolean>;
  markReceiptIssued(
    id: string,
    frozen: {
      exchangeRateId: string;
      frozenRateScaled: bigint;
      frozenRateDate: string;
      igtfRatePercent: number;
      igtfAmountMinor: bigint;
      totalChargedMinor: bigint;
      appliedToDocumentMinor: bigint;
    },
  ): Promise<Receipt>;

  listPayments(): Promise<readonly Payment[]>;
  findPaymentById(id: string, options?: { forUpdate?: boolean }): Promise<Payment | null>;
  createPayment(input: CreatePaymentRecord): Promise<Payment>;
  updatePayment(id: string, input: UpdatePaymentRecord): Promise<Payment | null>;
  deletePayment(id: string): Promise<boolean>;
  markPaymentIssued(
    id: string,
    frozen: {
      exchangeRateId: string;
      frozenRateScaled: bigint;
      frozenRateDate: string;
      appliedToDocumentMinor: bigint;
    },
  ): Promise<Payment>;
}
