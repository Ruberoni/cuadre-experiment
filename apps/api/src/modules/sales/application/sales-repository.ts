import type { DocumentCurrency } from "@cuadre/contracts";
import type {
  Invoice,
  PricedInvoiceLine,
  SalesOrder,
  TaxTotals,
  ValidatedSalesOrderLine,
  VesEquivalentTotals,
} from "../domain/sales.ts";

export type CreateSalesOrderRecord = {
  readonly customerId: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly documentDate: string;
  readonly notes: string | null;
  readonly lines: readonly ValidatedSalesOrderLine[];
  readonly totals: TaxTotals;
};

export type CreateInvoiceRecord = {
  readonly salesOrderId: string;
  readonly salesOrderNumber: string;
  readonly customerId: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly customerAddress: string | null;
  readonly companyLegalName: string;
  readonly companyRif: string;
  readonly companyAddress: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly notes: string | null;
  readonly lines: readonly PricedInvoiceLine[];
  readonly totals: TaxTotals;
  readonly vesEquivalent: VesEquivalentTotals;
};

export type UpdateInvoiceRecord = {
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly notes: string | null;
  readonly lines: readonly PricedInvoiceLine[];
  readonly totals: TaxTotals;
  readonly vesEquivalent: VesEquivalentTotals;
};

export type IssueInvoiceRecord = {
  readonly invoiceNumber: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly customerAddress: string | null;
  readonly companyLegalName: string;
  readonly companyRif: string;
  readonly companyAddress: string;
  readonly exchangeRateId: string;
  readonly frozenRateScaled: bigint;
  readonly frozenRateDate: string;
  readonly lines: readonly PricedInvoiceLine[];
  readonly totals: TaxTotals;
  readonly vesEquivalent: VesEquivalentTotals;
  readonly outstandingBalanceMinor: bigint;
};

export interface SalesRepository {
  listSalesOrders(): Promise<readonly SalesOrder[]>;
  findSalesOrderById(id: string, options?: { forUpdate?: boolean }): Promise<SalesOrder | null>;
  createSalesOrder(input: CreateSalesOrderRecord): Promise<SalesOrder>;
  updateSalesOrder(id: string, input: CreateSalesOrderRecord): Promise<SalesOrder | null>;
  deleteSalesOrder(id: string): Promise<boolean>;
  markSalesOrderIssued(
    id: string,
    frozen: { exchangeRateId: string; frozenRateScaled: bigint; frozenRateDate: string },
  ): Promise<SalesOrder>;
  markSalesOrderInvoiced(id: string, invoiceId: string): Promise<void>;

  listInvoices(): Promise<readonly Invoice[]>;
  listIssuedInvoices(): Promise<readonly Invoice[]>;
  findInvoiceById(id: string, options?: { forUpdate?: boolean }): Promise<Invoice | null>;
  findInvoiceBySalesOrderId(salesOrderId: string): Promise<Invoice | null>;
  createInvoice(input: CreateInvoiceRecord): Promise<Invoice>;
  updateInvoice(id: string, input: UpdateInvoiceRecord): Promise<Invoice | null>;
  deleteInvoice(id: string): Promise<boolean>;
  nextGaplessInvoiceNumber(): Promise<string>;
  markInvoiceIssued(id: string, input: IssueInvoiceRecord): Promise<Invoice>;
  updateInvoiceOutstandingBalance(id: string, nextOutstandingBalanceMinor: bigint): Promise<void>;
}
