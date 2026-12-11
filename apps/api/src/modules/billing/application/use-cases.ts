import type {
  CreatePaymentRequest,
  CreateReceiptRequest,
  PayableBalanceDto,
  ReceivableBalanceDto,
  UpdatePaymentRequest,
  UpdateReceiptRequest,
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
import { freezeExchangeRateForDate, getEffectiveExchangeRate } from "../../exchange-rates/index.ts";
import {
  applyGoodsReceiptBalanceReduction,
  getGoodsReceiptForBilling,
  listIssuedGoodsReceiptsForBilling,
} from "../../purchasing/index.ts";
import {
  applyInvoiceBalanceReduction,
  getInvoiceForBilling,
  listIssuedInvoicesForBilling,
} from "../../sales/index.ts";
import {
  calculateAppliedToDocumentMinor,
  calculateReceiptIgtf,
  type Payment,
  type Receipt,
  validateBillingDocumentDate,
} from "../domain/billing.ts";
import { createDrizzleBillingRepository } from "../infrastructure/drizzle-billing-repository.ts";

// Receipts (Cobros against one Issued Invoice)

export async function listReceipts(db: Database): Promise<Result<readonly Receipt[], never>> {
  const repo = createDrizzleBillingRepository(db);
  return ok(await repo.listReceipts());
}

export async function getReceipt(
  db: Database,
  id: string,
): Promise<Result<Receipt, "RECEIPT_NOT_FOUND">> {
  const repo = createDrizzleBillingRepository(db);
  const found = await repo.findReceiptById(id);
  if (!found) return err("RECEIPT_NOT_FOUND");
  return ok(found);
}

export async function createReceipt(
  db: Database,
  input: CreateReceiptRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<Receipt, "INVOICE_NOT_FOUND" | "INVOICE_NOT_ISSUED" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  const dateCheck = validateBillingDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    return invalid([{ field: "amountMinor", code: "AMOUNT_MUST_BE_POSITIVE" }]);
  }

  const invRes = await getInvoiceForBilling(db, input.invoiceId);
  if (!invRes.ok) return invRes;
  if (invRes.value.status !== "ISSUED" || !invRes.value.invoiceNumber) {
    return err("INVOICE_NOT_ISSUED");
  }

  const company = getCompanyConfig();
  const amountMinor = BigInt(input.amountMinor);
  const igtfRes = calculateReceiptIgtf({
    amountMinor,
    currency: input.currency,
    specialTaxpayer: company.specialTaxpayer,
    igtfRatePercent: company.igtfRatePercent,
  });
  if (!igtfRes.ok) {
    return invalid([{ field: "amountMinor", code: igtfRes.error }]);
  }

  // Preview applied amount in invoice currency (read-only lookup; authoritative calculation runs on issue)
  let previewApplied: bigint | null = null;
  if (input.currency === invRes.value.currency) {
    previewApplied = amountMinor;
  } else {
    const rateRes = await getEffectiveExchangeRate(db, dateCheck.value);
    if (rateRes.ok) {
      const appRes = calculateAppliedToDocumentMinor({
        amountMinor,
        settlementCurrency: input.currency,
        documentCurrency: invRes.value.currency,
        frozenRate: rateRes.value.rate,
      });
      if (appRes.ok) {
        previewApplied = appRes.value;
      }
    }
  }

  const invoiceNumber = invRes.value.invoiceNumber;
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const created = await repo.createReceipt({
      invoiceId: invRes.value.id,
      invoiceNumber,
      invoiceCurrency: invRes.value.currency,
      customerId: invRes.value.customerId,
      customerLegalName: invRes.value.customerLegalName,
      customerRif: invRes.value.customerRif,
      documentDate: dateCheck.value,
      currency: input.currency,
      amountMinor,
      igtfRatePercent: igtfRes.value.igtfRatePercent,
      igtfAmountMinor: igtfRes.value.igtfAmountMinor,
      totalChargedMinor: igtfRes.value.totalChargedMinor,
      appliedToDocumentMinor: previewApplied,
      notes: input.notes?.trim() || null,
    });
    return ok(created);
  });
}

export async function updateReceipt(
  db: Database,
  id: string,
  patch: UpdateReceiptRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<Receipt, "RECEIPT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const existing = await repo.findReceiptById(id, { forUpdate: true });
    if (!existing) return err("RECEIPT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const nextDate = patch.documentDate ?? existing.documentDate;
    const dateCheck = validateBillingDocumentDate(nextDate, today);
    if (!dateCheck.ok) {
      if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
        return err("FUTURE_DOCUMENT_DATE");
      }
      return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
    }

    const nextCurrency = patch.currency ?? existing.currency;
    const nextAmountMinor =
      patch.amountMinor !== undefined ? BigInt(patch.amountMinor) : existing.amountMinor;
    if (nextAmountMinor <= 0n) {
      return invalid([{ field: "amountMinor", code: "AMOUNT_MUST_BE_POSITIVE" }]);
    }

    const company = getCompanyConfig();
    const igtfRes = calculateReceiptIgtf({
      amountMinor: nextAmountMinor,
      currency: nextCurrency,
      specialTaxpayer: company.specialTaxpayer,
      igtfRatePercent: company.igtfRatePercent,
    });
    if (!igtfRes.ok) {
      return invalid([{ field: "amountMinor", code: igtfRes.error }]);
    }

    let previewApplied: bigint | null = null;
    if (nextCurrency === existing.invoiceCurrency) {
      previewApplied = nextAmountMinor;
    } else {
      const rateRes = await getEffectiveExchangeRate(tx, dateCheck.value);
      if (rateRes.ok) {
        const appRes = calculateAppliedToDocumentMinor({
          amountMinor: nextAmountMinor,
          settlementCurrency: nextCurrency,
          documentCurrency: existing.invoiceCurrency,
          frozenRate: rateRes.value.rate,
        });
        if (appRes.ok) {
          previewApplied = appRes.value;
        }
      }
    }

    const updated = await repo.updateReceipt(id, {
      documentDate: dateCheck.value,
      currency: nextCurrency,
      amountMinor: nextAmountMinor,
      igtfRatePercent: igtfRes.value.igtfRatePercent,
      igtfAmountMinor: igtfRes.value.igtfAmountMinor,
      totalChargedMinor: igtfRes.value.totalChargedMinor,
      appliedToDocumentMinor: previewApplied,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
    });
    if (!updated) return err("RECEIPT_NOT_FOUND");
    return ok(updated);
  });
}

export async function deleteReceipt(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "RECEIPT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const existing = await repo.findReceiptById(id, { forUpdate: true });
    if (!existing) return err("RECEIPT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deleteReceipt(id);
    return ok({ deleted: true as const });
  });
}

/**
 * Issues a Customer Receipt synchronously in ONE DB transaction (ADR-005, ADR-006, ADR-008, ADR-013):
 * 1. Freezes the BCV exchange rate for the receipt's DocumentDate.
 * 2. Computes IGTF 3% on top if receipt is in USD (SpecialTaxpayer).
 * 3. Converts ONLY the base amount (never IGTF) into the invoice's currency at the receipt's own frozen rate.
 * 4. Reduces the invoice's outstanding balance (rejecting OVERPAYMENT and rolling back atomically).
 */
export async function issueReceipt(
  db: Database,
  id: string,
): Promise<
  Result<
    Receipt,
    | "RECEIPT_NOT_FOUND"
    | "DOCUMENT_ALREADY_ISSUED"
    | "INVOICE_NOT_FOUND"
    | "INVOICE_NOT_ISSUED"
    | "MISSING_EXCHANGE_RATE"
    | "OVERPAYMENT"
    | "ZERO_APPLIED_AMOUNT"
  >
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const receipt = await repo.findReceiptById(id, { forUpdate: true });
    if (!receipt) return err("RECEIPT_NOT_FOUND");
    if (receipt.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const frozenRes = await freezeExchangeRateForDate(tx, receipt.documentDate);
    if (!frozenRes.ok) return frozenRes;

    const company = getCompanyConfig();
    const igtfRes = calculateReceiptIgtf({
      amountMinor: receipt.amountMinor,
      currency: receipt.currency,
      specialTaxpayer: company.specialTaxpayer,
      igtfRatePercent: company.igtfRatePercent,
    });
    if (!igtfRes.ok) {
      throw new Error(`Invalid receipt IGTF calculation: ${igtfRes.error}`);
    }

    const appliedRes = calculateAppliedToDocumentMinor({
      amountMinor: receipt.amountMinor,
      settlementCurrency: receipt.currency,
      documentCurrency: receipt.invoiceCurrency,
      frozenRate: frozenRes.value.rate,
    });
    if (!appliedRes.ok) {
      if (appliedRes.error === "ZERO_APPLIED_AMOUNT") {
        return err("ZERO_APPLIED_AMOUNT");
      }
      throw new Error(`Failed to convert receipt amount: ${appliedRes.error}`);
    }

    const reduceRes = await applyInvoiceBalanceReduction(tx, receipt.invoiceId, appliedRes.value);
    if (!reduceRes.ok) {
      return reduceRes;
    }

    const issued = await repo.markReceiptIssued(receipt.id, {
      exchangeRateId: frozenRes.value.id,
      frozenRateScaled: frozenRes.value.rate.scaled,
      frozenRateDate: frozenRes.value.effectiveDate,
      igtfRatePercent: igtfRes.value.igtfRatePercent,
      igtfAmountMinor: igtfRes.value.igtfAmountMinor,
      totalChargedMinor: igtfRes.value.totalChargedMinor,
      appliedToDocumentMinor: appliedRes.value,
    });

    return ok(issued);
  });
}

// Payments (Pagos against one Issued Goods Receipt — NO IGTF in MVP)

export async function listPayments(db: Database): Promise<Result<readonly Payment[], never>> {
  const repo = createDrizzleBillingRepository(db);
  return ok(await repo.listPayments());
}

export async function getPayment(
  db: Database,
  id: string,
): Promise<Result<Payment, "PAYMENT_NOT_FOUND">> {
  const repo = createDrizzleBillingRepository(db);
  const found = await repo.findPaymentById(id);
  if (!found) return err("PAYMENT_NOT_FOUND");
  return ok(found);
}

export async function createPayment(
  db: Database,
  input: CreatePaymentRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<Payment, "GOODS_RECEIPT_NOT_FOUND" | "GOODS_RECEIPT_NOT_ISSUED" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  const dateCheck = validateBillingDocumentDate(input.documentDate, today);
  if (!dateCheck.ok) {
    if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
      return err("FUTURE_DOCUMENT_DATE");
    }
    return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
  }

  if (!Number.isSafeInteger(input.amountMinor) || input.amountMinor <= 0) {
    return invalid([{ field: "amountMinor", code: "AMOUNT_MUST_BE_POSITIVE" }]);
  }

  const grRes = await getGoodsReceiptForBilling(db, input.goodsReceiptId);
  if (!grRes.ok) return grRes;
  if (grRes.value.status !== "ISSUED") {
    return err("GOODS_RECEIPT_NOT_ISSUED");
  }

  const amountMinor = BigInt(input.amountMinor);
  let previewApplied: bigint | null = null;
  if (input.currency === grRes.value.currency) {
    previewApplied = amountMinor;
  } else {
    const rateRes = await getEffectiveExchangeRate(db, dateCheck.value);
    if (rateRes.ok) {
      const appRes = calculateAppliedToDocumentMinor({
        amountMinor,
        settlementCurrency: input.currency,
        documentCurrency: grRes.value.currency,
        frozenRate: rateRes.value.rate,
      });
      if (appRes.ok) {
        previewApplied = appRes.value;
      }
    }
  }

  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const created = await repo.createPayment({
      goodsReceiptId: grRes.value.id,
      goodsReceiptNumber: grRes.value.receiptNumber,
      supplierInvoiceNumber: grRes.value.supplierInvoiceNumber,
      goodsReceiptCurrency: grRes.value.currency,
      supplierId: grRes.value.supplierId,
      supplierLegalName: grRes.value.supplierLegalName,
      supplierRif: grRes.value.supplierRif,
      documentDate: dateCheck.value,
      currency: input.currency,
      amountMinor,
      appliedToDocumentMinor: previewApplied,
      notes: input.notes?.trim() || null,
    });
    return ok(created);
  });
}

export async function updatePayment(
  db: Database,
  id: string,
  patch: UpdatePaymentRequest,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<Payment, "PAYMENT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED" | "FUTURE_DOCUMENT_DATE">
  | ValidationFailure<string, string>
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const existing = await repo.findPaymentById(id, { forUpdate: true });
    if (!existing) return err("PAYMENT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const nextDate = patch.documentDate ?? existing.documentDate;
    const dateCheck = validateBillingDocumentDate(nextDate, today);
    if (!dateCheck.ok) {
      if (dateCheck.error === "FUTURE_DOCUMENT_DATE") {
        return err("FUTURE_DOCUMENT_DATE");
      }
      return invalid([{ field: "documentDate", code: "INVALID_DATE" }]);
    }

    const nextCurrency = patch.currency ?? existing.currency;
    const nextAmountMinor =
      patch.amountMinor !== undefined ? BigInt(patch.amountMinor) : existing.amountMinor;
    if (nextAmountMinor <= 0n) {
      return invalid([{ field: "amountMinor", code: "AMOUNT_MUST_BE_POSITIVE" }]);
    }

    let previewApplied: bigint | null = null;
    if (nextCurrency === existing.goodsReceiptCurrency) {
      previewApplied = nextAmountMinor;
    } else {
      const rateRes = await getEffectiveExchangeRate(tx, dateCheck.value);
      if (rateRes.ok) {
        const appRes = calculateAppliedToDocumentMinor({
          amountMinor: nextAmountMinor,
          settlementCurrency: nextCurrency,
          documentCurrency: existing.goodsReceiptCurrency,
          frozenRate: rateRes.value.rate,
        });
        if (appRes.ok) {
          previewApplied = appRes.value;
        }
      }
    }

    const updated = await repo.updatePayment(id, {
      documentDate: dateCheck.value,
      currency: nextCurrency,
      amountMinor: nextAmountMinor,
      appliedToDocumentMinor: previewApplied,
      notes: patch.notes !== undefined ? patch.notes?.trim() || null : existing.notes,
    });
    if (!updated) return err("PAYMENT_NOT_FOUND");
    return ok(updated);
  });
}

export async function deletePayment(
  db: Database,
  id: string,
): Promise<Result<{ deleted: true }, "PAYMENT_NOT_FOUND" | "DOCUMENT_ALREADY_ISSUED">> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const existing = await repo.findPaymentById(id, { forUpdate: true });
    if (!existing) return err("PAYMENT_NOT_FOUND");
    if (existing.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");
    await repo.deletePayment(id);
    return ok({ deleted: true as const });
  });
}

/**
 * Issues a Supplier Payment synchronously in ONE DB transaction (ADR-005, ADR-008, ADR-013):
 * 1. Freezes the BCV exchange rate for the payment's DocumentDate.
 * 2. Converts payment amount into the goods receipt's currency at the payment's own frozen rate.
 * 3. Reduces the goods receipt's outstanding balance (rejecting OVERPAYMENT and rolling back atomically).
 */
export async function issuePayment(
  db: Database,
  id: string,
): Promise<
  Result<
    Payment,
    | "PAYMENT_NOT_FOUND"
    | "DOCUMENT_ALREADY_ISSUED"
    | "GOODS_RECEIPT_NOT_FOUND"
    | "GOODS_RECEIPT_NOT_ISSUED"
    | "MISSING_EXCHANGE_RATE"
    | "OVERPAYMENT"
    | "ZERO_APPLIED_AMOUNT"
  >
> {
  return runInTransaction(db, async (tx) => {
    const repo = createDrizzleBillingRepository(tx);
    const payment = await repo.findPaymentById(id, { forUpdate: true });
    if (!payment) return err("PAYMENT_NOT_FOUND");
    if (payment.status !== "DRAFT") return err("DOCUMENT_ALREADY_ISSUED");

    const frozenRes = await freezeExchangeRateForDate(tx, payment.documentDate);
    if (!frozenRes.ok) return frozenRes;

    const appliedRes = calculateAppliedToDocumentMinor({
      amountMinor: payment.amountMinor,
      settlementCurrency: payment.currency,
      documentCurrency: payment.goodsReceiptCurrency,
      frozenRate: frozenRes.value.rate,
    });
    if (!appliedRes.ok) {
      if (appliedRes.error === "ZERO_APPLIED_AMOUNT") {
        return err("ZERO_APPLIED_AMOUNT");
      }
      throw new Error(`Failed to convert payment amount: ${appliedRes.error}`);
    }

    const reduceRes = await applyGoodsReceiptBalanceReduction(
      tx,
      payment.goodsReceiptId,
      appliedRes.value,
    );
    if (!reduceRes.ok) {
      return reduceRes;
    }

    const issued = await repo.markPaymentIssued(payment.id, {
      exchangeRateId: frozenRes.value.id,
      frozenRateScaled: frozenRes.value.rate.scaled,
      frozenRateDate: frozenRes.value.effectiveDate,
      appliedToDocumentMinor: appliedRes.value,
    });

    return ok(issued);
  });
}

// Outstanding Balances (Por cobrar / Por pagar)

export async function listReceivableBalances(
  db: Database,
  onlyOpen = false,
): Promise<
  Result<
    {
      readonly items: readonly ReceivableBalanceDto[];
      readonly totals: {
        readonly usdOutstandingMinor: number;
        readonly vesOutstandingMinor: number;
      };
    },
    never
  >
> {
  const invoices = await listIssuedInvoicesForBilling(db);
  const filtered = onlyOpen ? invoices.filter((inv) => inv.outstandingBalanceMinor > 0n) : invoices;

  let usdOutstandingMinor = 0n;
  let vesOutstandingMinor = 0n;

  const items: ReceivableBalanceDto[] = filtered.map((inv) => {
    if (inv.currency === "USD") {
      usdOutstandingMinor += inv.outstandingBalanceMinor;
    } else {
      vesOutstandingMinor += inv.outstandingBalanceMinor;
    }
    const settledMinor = inv.totalMinor - inv.outstandingBalanceMinor;
    return {
      invoiceId: inv.id,
      invoiceNumber: inv.invoiceNumber ?? "",
      customerId: inv.customerId,
      customerLegalName: inv.customerLegalName,
      customerRif: inv.customerRif,
      documentDate: inv.documentDate,
      currency: inv.currency,
      totalMinor: Number(inv.totalMinor),
      settledMinor: Number(settledMinor),
      outstandingBalanceMinor: Number(inv.outstandingBalanceMinor),
    };
  });

  return ok({
    items,
    totals: {
      usdOutstandingMinor: Number(usdOutstandingMinor),
      vesOutstandingMinor: Number(vesOutstandingMinor),
    },
  });
}

export async function listPayableBalances(
  db: Database,
  onlyOpen = false,
): Promise<
  Result<
    {
      readonly items: readonly PayableBalanceDto[];
      readonly totals: {
        readonly usdOutstandingMinor: number;
        readonly vesOutstandingMinor: number;
      };
    },
    never
  >
> {
  const goodsReceipts = await listIssuedGoodsReceiptsForBilling(db);
  const filtered = onlyOpen
    ? goodsReceipts.filter((gr) => gr.outstandingBalanceMinor > 0n)
    : goodsReceipts;

  let usdOutstandingMinor = 0n;
  let vesOutstandingMinor = 0n;

  const items: PayableBalanceDto[] = filtered.map((gr) => {
    if (gr.currency === "USD") {
      usdOutstandingMinor += gr.outstandingBalanceMinor;
    } else {
      vesOutstandingMinor += gr.outstandingBalanceMinor;
    }
    const settledMinor = gr.totalMinor - gr.outstandingBalanceMinor;
    return {
      goodsReceiptId: gr.id,
      receiptNumber: gr.receiptNumber,
      supplierInvoiceNumber: gr.supplierInvoiceNumber,
      supplierId: gr.supplierId,
      supplierLegalName: gr.supplierLegalName,
      supplierRif: gr.supplierRif,
      documentDate: gr.documentDate,
      currency: gr.currency,
      totalMinor: Number(gr.totalMinor),
      settledMinor: Number(settledMinor),
      outstandingBalanceMinor: Number(gr.outstandingBalanceMinor),
    };
  });

  return ok({
    items,
    totals: {
      usdOutstandingMinor: Number(usdOutstandingMinor),
      vesOutstandingMinor: Number(vesOutstandingMinor),
    },
  });
}
