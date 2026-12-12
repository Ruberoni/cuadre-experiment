import type {
  CreateInvoiceRequest,
  CreateSalesOrderRequest,
  UpdateInvoiceRequest,
  UpdateSalesOrderRequest,
} from "@cuadre/contracts";
import {
  err,
  invalid,
  ok,
  type Result,
  todayVenezuelaIsoDate,
  type ValidationFailure,
} from "@cuadre/shared-kernel";
import { getCompanyConfig } from "../../../config/company.ts";
import type { Database } from "../../../db/client.ts";
import { runInTransaction } from "../../../db/transaction.ts";
import { getProductById } from "../../catalog/index.ts";
import { freezeExchangeRateForDate, getEffectiveExchangeRate } from "../../exchange-rates/index.ts";
import { recordOutboundStock } from "../../inventory/index.ts";
import { getCustomerById, getPartnerById } from "../../partners/index.ts";
import {
  type Invoice,
  priceInvoiceFromSalesOrder,
  type SalesOrder,
  type SalesProductSnapshot,
  validateSalesDocumentDate,
  validateSalesOrderLines,
} from "../domain/sales.ts";
import { createDrizzleSalesRepository } from "../infrastructure/drizzle-sales-repository.ts";

async function loadProductSnapshots(
  db: Database,
  productIds: readonly string[],
): Promise<Map<string, SalesProductSnapshot>> {
  const uniqueIds = [...new Set(productIds)];
  const map = new Map<string, SalesProductSnapshot>();
  for (const id of uniqueIds) {
    const res = await getProductById(db, id);
    if (res.ok) {
      map.set(id, {
        id: res.value.id,
        sku: res.value.sku,
        name: res.value.name,
        unitOfMeasure: res.value.unitOfMeasure,
        ivaRate: res.value.ivaRate,
        salePriceMinor: res.value.salePrice.amountMinor,
      });
    }
  }
  return map;
}

// Sales Orders

export async function listSalesOrders(db: Database): Promise<Result<readonly SalesOrder[], never>> {
  const repo = createDrizzleSalesRepository(db);
  return ok(await repo.listSalesOrders());
}

export async function getSalesOrder(
  db: Database,
  id: string,
): Promise<Result<SalesOrder, "SALES_ORDER_NOT_FOUND">> {
  const repo = createDrizzleSalesRepository(db);
  const found = await repo.findSalesOrderById(id);
  if (!found) return err("SALES_ORDER_NOT_FOUND");
  return ok(found);
}

export async function createSalesOrder(
  db: Database,
  input: CreateSalesOrderRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<SalesOrder, "PARTNER_NOT_FOUND" | "PARTNER_NOT_CUSTOMER" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  const dateCheck = validateSalesDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  const customerRes = await getCustomerById(db, input.customerId);
  if (!customerRes.ok) {
    return customerRes;
  }

  const productsById = await loadProductSnapshots(
    db,
    input.lines.map((l) => l.productId),
  );
  const linesCheck = validateSalesOrderLines(input.lines, productsById);
  if (!linesCheck.ok) {
    return linesCheck;
  }

  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const created = await repo.createSalesOrder({
      customerId: customerRes.value.id,
      customerLegalName: customerRes.value.legalName,
      customerRif: customerRes.value.rif,
      documentDate: dateCheck.value,
      notes: input.notes?.trim() || null,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });
    return ok(created);
  });
}

export async function updateSalesOrder(
  db: Database,
  id: string,
  patch: UpdateSalesOrderRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<
      SalesOrder,
      | "SALES_ORDER_NOT_FOUND"
      | "DOCUMENT_ALREADY_ISSUED"
      | "PARTNER_NOT_FOUND"
      | "PARTNER_NOT_CUSTOMER"
      | "FUTURE_DOCUMENT_DATE"
    >
  | ValidationFailure<string, string>
> {
  const repo = createDrizzleSalesRepository(db);
  const existing = await repo.findSalesOrderById(id);
  if (!existing) {
    return err("SALES_ORDER_NOT_FOUND");
  }
  if (existing.status !== "DRAFT") {
    return err("DOCUMENT_ALREADY_ISSUED");
  }

  const nextDate = patch.documentDate ?? existing.documentDate;
  const dateCheck = validateSalesDocumentDate(nextDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  const nextCustomerId = patch.customerId ?? existing.customerId;
  const customerRes = await getCustomerById(db, nextCustomerId);
  if (!customerRes.ok) {
    return customerRes;
  }

  const rawLines =
    patch.lines ??
    existing.lines.map((l) => ({
      productId: l.productId,
      quantityMilli: Number(l.quantityMilli),
      unitPriceUsdMinor: Number(l.unitPriceUsdMinor),
    }));

  const productsById = await loadProductSnapshots(
    db,
    rawLines.map((l) => l.productId),
  );
  const linesCheck = validateSalesOrderLines(rawLines, productsById);
  if (!linesCheck.ok) {
    return linesCheck;
  }

  return runInTransaction(db, async (tx) => {
    const txRepo = createDrizzleSalesRepository(tx);
    const locked = await txRepo.findSalesOrderById(id, { forUpdate: true });
    if (!locked) return err("SALES_ORDER_NOT_FOUND");
    if (locked.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const saved = await txRepo.updateSalesOrder(id, {
      customerId: customerRes.value.id,
      customerLegalName: customerRes.value.legalName,
      customerRif: customerRes.value.rif,
      documentDate: dateCheck.value,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      lines: linesCheck.value.lines,
      totals: linesCheck.value.totals,
    });
    if (!saved) return err("SALES_ORDER_NOT_FOUND");
    return ok(saved);
  });
}

export async function deleteSalesOrder(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "SALES_ORDER_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const existing = await repo.findSalesOrderById(id, { forUpdate: true });
    if (!existing) return err("SALES_ORDER_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deleteSalesOrder(id);
    return ok({ deleted: true as const });
  });
}

export async function issueSalesOrder(
  db: Database,
  id: string,
): Promise<
  Result<SalesOrder, "SALES_ORDER_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "MISSING_EXCHANGE_RATE">
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const existing = await repo.findSalesOrderById(id, { forUpdate: true });
    if (!existing) return err("SALES_ORDER_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const frozenRes = await freezeExchangeRateForDate(tx, existing.documentDate);
    if (!frozenRes.ok) {
      return frozenRes;
    }

    const issued = await repo.markSalesOrderIssued(id, {
      exchangeRateId: frozenRes.value.id,
      frozenRateScaled: frozenRes.value.rate.scaled,
      frozenRateDate: frozenRes.value.effectiveDate,
    });
    return ok(issued);
  });
}

// Invoices

export async function listInvoices(db: Database): Promise<Result<readonly Invoice[], never>> {
  const repo = createDrizzleSalesRepository(db);
  return ok(await repo.listInvoices());
}

export async function getInvoice(
  db: Database,
  id: string,
): Promise<Result<Invoice, "INVOICE_NOT_FOUND">> {
  const repo = createDrizzleSalesRepository(db);
  const found = await repo.findInvoiceById(id);
  if (!found) return err("INVOICE_NOT_FOUND");
  return ok(found);
}

export async function createInvoice(
  db: Database,
  input: CreateInvoiceRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<
      Invoice,
      | "SALES_ORDER_NOT_FOUND"
      | "SALES_ORDER_NOT_ISSUED"
      | "SALES_ORDER_ALREADY_INVOICED"
      | "FUTURE_DOCUMENT_DATE"
    >
  | ValidationFailure<string, string>
> {
  const dateCheck = validateSalesDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const so = await repo.findSalesOrderById(input.salesOrderId, { forUpdate: true });
    if (!so) return err("SALES_ORDER_NOT_FOUND");
    if (so.status !== "ISSUED") return err("SALES_ORDER_NOT_ISSUED");

    const existingInv = await repo.findInvoiceBySalesOrderId(so.id);
    if (existingInv || so.invoicedByInvoiceId) {
      return err("SALES_ORDER_ALREADY_INVOICED");
    }

    const customerRes = await getPartnerById(tx, so.customerId);
    const customerLegalName = customerRes.ok ? customerRes.value.legalName : so.customerLegalName;
    const customerRif = customerRes.ok ? customerRes.value.rif : so.customerRif;
    const customerAddress = customerRes.ok ? customerRes.value.address : null;
    const company = getCompanyConfig();

    // Preview pricing for draft (read-only rate lookup; never freezes a rate in Draft!)
    const previewRateRes =
      input.currency === "VES" ? await getEffectiveExchangeRate(tx, dateCheck.value) : null;
    const previewRate = previewRateRes?.ok ? previewRateRes.value.rate : null;

    const priced = priceInvoiceFromSalesOrder(so.lines, input.currency, previewRate);
    if (!priced.ok) {
      throw new Error(`Invoice pricing overflow: ${priced.error}`);
    }

    const created = await repo.createInvoice({
      salesOrderId: so.id,
      salesOrderNumber: so.orderNumber,
      customerId: so.customerId,
      customerLegalName,
      customerRif,
      customerAddress,
      companyLegalName: company.legalName,
      companyRif: company.rif,
      companyAddress: company.address,
      currency: input.currency,
      documentDate: dateCheck.value,
      notes: input.notes?.trim() || null,
      lines: priced.value.lines,
      totals: priced.value.totals,
      vesEquivalent: priced.value.vesEquivalent,
    });

    return ok(created);
  });
}

export async function updateInvoice(
  db: Database,
  id: string,
  patch: UpdateInvoiceRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<Invoice, "INVOICE_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const existing = await repo.findInvoiceById(id, { forUpdate: true });
    if (!existing) return err("INVOICE_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const nextDate = patch.documentDate ?? existing.documentDate;
    const dateCheck = validateSalesDocumentDate(nextDate, today);
    if (!dateCheck.ok) {
      if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
        return err("FUTURE_DOCUMENT_DATE");
      }
      return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
    }

    const nextCurrency = patch.currency ?? existing.currency;
    const so = await repo.findSalesOrderById(existing.salesOrderId);
    if (!so) {
      throw new Error(`Orphaned invoice ${id} without sales order ${existing.salesOrderId}`);
    }

    const previewRateRes =
      nextCurrency === "VES" ? await getEffectiveExchangeRate(tx, dateCheck.value) : null;
    const previewRate = previewRateRes?.ok ? previewRateRes.value.rate : null;

    const priced = priceInvoiceFromSalesOrder(so.lines, nextCurrency, previewRate);
    if (!priced.ok) {
      throw new Error(`Invoice pricing overflow: ${priced.error}`);
    }

    const updated = await repo.updateInvoice(id, {
      currency: nextCurrency,
      documentDate: dateCheck.value,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
      lines: priced.value.lines,
      totals: priced.value.totals,
      vesEquivalent: priced.value.vesEquivalent,
    });
    if (!updated) return err("INVOICE_NOT_FOUND");
    return ok(updated);
  });
}

export async function deleteInvoice(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "INVOICE_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const existing = await repo.findInvoiceById(id, { forUpdate: true });
    if (!existing) return err("INVOICE_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deleteInvoice(id);
    return ok({ deleted: true as const });
  });
}

/**
 * Issues an Invoice synchronously in ONE PostgreSQL transaction (ADR-005, ADR-007, ADR-008, ADR-013):
 * 1. Locks invoice and sales order; verifies Draft invoice and Issued un-invoiced Sales Order.
 * 2. Freezes the BCV exchange rate for the invoice's DocumentDate.
 * 3. Snapshots customer legal name, RIF, and address at issue time, plus company data from config.
 * 4. Prices lines & totals at frozen rate (VES unit-price conversion or USD + VES equivalent on totals).
 * 5. Allocates gapless 8-digit sequential invoice number (00000001) transactionally.
 * 6. Posts outbound stock movements in Kardex (using current weighted average cost in USD);
 *    any INSUFFICIENT_STOCK rolls back the entire transaction (no stock drift, no number gap, no frozen rate).
 * 7. Marks invoice Issued, opens receivable outstanding balance, and closes the Sales Order.
 */
export async function issueInvoice(
  db: Database,
  id: string,
): Promise<
  Result<
    Invoice,
    | "INVOICE_NOT_FOUND"
    | "DOCUMENT_ALREADY_ISSUED"
    | "SALES_ORDER_NOT_ISSUED"
    | "SALES_ORDER_ALREADY_INVOICED"
    | "MISSING_EXCHANGE_RATE"
    | "INSUFFICIENT_STOCK"
  >
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleSalesRepository(tx);
    const invoice = await repo.findInvoiceById(id, { forUpdate: true });
    if (!invoice) return err("INVOICE_NOT_FOUND");
    if (invoice.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const so = await repo.findSalesOrderById(invoice.salesOrderId, { forUpdate: true });
    if (!so || so.status !== "ISSUED") {
      return err("SALES_ORDER_NOT_ISSUED");
    }
    if (so.invoicedByInvoiceId) {
      return err("SALES_ORDER_ALREADY_INVOICED");
    }

    const frozenRes = await freezeExchangeRateForDate(tx, invoice.documentDate);
    if (!frozenRes.ok) {
      return frozenRes;
    }

    // Snapshot customer data at ISSUE time so later edits to the Partner never alter issued invoices
    const customerRes = await getPartnerById(tx, invoice.customerId);
    const customerLegalName = customerRes.ok
      ? customerRes.value.legalName
      : invoice.customerLegalName;
    const customerRif = customerRes.ok ? customerRes.value.rif : invoice.customerRif;
    const customerAddress = customerRes.ok ? customerRes.value.address : invoice.customerAddress;
    const company = getCompanyConfig();

    const priced = priceInvoiceFromSalesOrder(so.lines, invoice.currency, frozenRes.value.rate);
    if (!priced.ok) {
      throw new Error(`Invoice pricing overflow: ${priced.error}`);
    }

    // Transactional gapless counter: rolls back cleanly if any outbound stock check fails
    const invoiceNumber = await repo.nextGaplessInvoiceNumber();

    for (const line of priced.value.lines) {
      const invRes = await recordOutboundStock(tx, {
        productId: line.productId,
        movementDate: invoice.documentDate,
        quantityMilli: line.quantityMilli,
        sourceType: "INVOICE",
        sourceId: invoice.id,
        sourceReference: invoiceNumber,
      });
      if (!invRes.ok) {
        if (invRes.error === "INSUFFICIENT_STOCK") {
          return err("INSUFFICIENT_STOCK");
        }
        throw new Error(`Failed to post outbound stock movement: ${invRes.error}`);
      }
    }

    const issued = await repo.markInvoiceIssued(invoice.id, {
      invoiceNumber,
      customerLegalName,
      customerRif,
      customerAddress,
      companyLegalName: company.legalName,
      companyRif: company.rif,
      companyAddress: company.address,
      exchangeRateId: frozenRes.value.id,
      frozenRateScaled: frozenRes.value.rate.scaled,
      frozenRateDate: frozenRes.value.effectiveDate,
      lines: priced.value.lines,
      totals: priced.value.totals,
      vesEquivalent: priced.value.vesEquivalent,
      outstandingBalanceMinor: priced.value.totals.totalMinor,
    });

    await repo.markSalesOrderInvoiced(so.id, invoice.id);

    return ok(issued);
  });
}
