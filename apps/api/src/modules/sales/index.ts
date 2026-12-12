import type { DocumentCurrency, DocumentStatus } from "@cuadre/contracts";
import { err, ok, type Result } from "@cuadre/shared-kernel";
import type { DbExecutor } from "../../db/client.ts";
import {
  createInvoice,
  createSalesOrder,
  issueInvoice,
  issueSalesOrder,
  listInvoices,
  listSalesOrders,
} from "./application/use-cases.ts";
import { createSalesRoutes } from "./http/sales.routes.ts";
import { createDrizzleSalesRepository } from "./infrastructure/drizzle-sales-repository.ts";

export {
  createInvoice,
  createSalesOrder,
  createSalesRoutes,
  issueInvoice,
  issueSalesOrder,
  listInvoices,
  listSalesOrders,
};
export type { Invoice, InvoiceLine, SalesOrder, SalesOrderLine } from "./domain/sales.ts";

export type InvoiceBillingView = {
  readonly id: string;
  readonly invoiceNumber: string | null;
  readonly customerId: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly status: DocumentStatus;
  readonly totalMinor: bigint;
  readonly outstandingBalanceMinor: bigint;
};

export async function getInvoiceForBilling(
  db: DbExecutor,
  id: string,
  options?: { forUpdate?: boolean },
): Promise<Result<InvoiceBillingView, "INVOICE_NOT_FOUND">> {
  const repo = createDrizzleSalesRepository(db);
  const inv = await repo.findInvoiceById(id, options);
  if (!inv) {
    return err("INVOICE_NOT_FOUND");
  }
  return ok({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    customerId: inv.customerId,
    customerLegalName: inv.customerLegalName,
    customerRif: inv.customerRif,
    currency: inv.currency,
    documentDate: inv.documentDate,
    status: inv.status,
    totalMinor: inv.totalMinor,
    outstandingBalanceMinor: inv.outstandingBalanceMinor,
  });
}

export async function applyInvoiceBalanceReduction(
  db: DbExecutor,
  id: string,
  appliedAmountMinor: bigint,
): Promise<
  Result<
    { readonly newOutstandingBalanceMinor: bigint },
    "INVOICE_NOT_FOUND" | "INVOICE_NOT_ISSUED" | "OVERPAYMENT" | "ZERO_APPLIED_AMOUNT"
  >
> {
  if (appliedAmountMinor <= 0n) {
    return err("ZERO_APPLIED_AMOUNT");
  }
  const repo = createDrizzleSalesRepository(db);
  const inv = await repo.findInvoiceById(id, { forUpdate: true });
  if (!inv) {
    return err("INVOICE_NOT_FOUND");
  }
  if (inv.status !== "ISSUED") {
    return err("INVOICE_NOT_ISSUED");
  }
  if (appliedAmountMinor > inv.outstandingBalanceMinor) {
    return err("OVERPAYMENT");
  }
  const next = inv.outstandingBalanceMinor - appliedAmountMinor;
  await repo.updateInvoiceOutstandingBalance(id, next);
  return ok({ newOutstandingBalanceMinor: next });
}

export async function listIssuedInvoicesForBilling(
  db: DbExecutor,
): Promise<readonly InvoiceBillingView[]> {
  const repo = createDrizzleSalesRepository(db);
  const items = await repo.listIssuedInvoices();
  return items.map((inv) => ({
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    customerId: inv.customerId,
    customerLegalName: inv.customerLegalName,
    customerRif: inv.customerRif,
    currency: inv.currency,
    documentDate: inv.documentDate,
    status: inv.status,
    totalMinor: inv.totalMinor,
    outstandingBalanceMinor: inv.outstandingBalanceMinor,
  }));
}
