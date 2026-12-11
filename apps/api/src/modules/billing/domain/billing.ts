import type { DocumentCurrency, DocumentStatus } from "@cuadre/contracts";
import {
  compareIsoDates,
  convertMoney,
  createMoney,
  divRoundHalfAwayFromZero,
  err,
  isValidIsoDate,
  ok,
  type Rate,
  type Result,
  todayVenezuelaIsoDate,
} from "@cuadre/shared-kernel";

export type Receipt = {
  readonly id: string;
  readonly receiptNumber: string;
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
  readonly status: DocumentStatus;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly notes: string | null;
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type Payment = {
  readonly id: string;
  readonly paymentNumber: string;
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
  readonly status: DocumentStatus;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly notes: string | null;
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type IgtfCalculation = {
  readonly igtfRatePercent: number;
  readonly igtfAmountMinor: bigint;
  readonly totalChargedMinor: bigint;
};

export function validateBillingDocumentDate(
  documentDate: string,
  today: string = todayVenezuelaIsoDate(),
): Result<string, "INVALID_DATE" | "FUTURE_DOCUMENT_DATE"> {
  const trimmed = documentDate.trim();
  if (!isValidIsoDate(trimmed)) {
    return err("INVALID_DATE");
  }
  if (compareIsoDates(trimmed, today) > 0) {
    return err("FUTURE_DOCUMENT_DATE");
  }
  return ok(trimmed);
}

/**
 * Computes Venezuelan IGTF (ADR-006):
 * - Applies ONLY to customer Receipts in foreign currency (USD) when the business is a SpecialTaxpayer.
 * - Charged ON TOP of the applied amount (`totalCharged = amount + igtf`).
 * - Never appears on invoices and NEVER reduces the invoice's outstanding balance.
 */
export function calculateReceiptIgtf(input: {
  readonly amountMinor: bigint;
  readonly currency: DocumentCurrency;
  readonly specialTaxpayer: boolean;
  readonly igtfRatePercent: number;
}): Result<IgtfCalculation, "INVALID_AMOUNT" | "INVALID_IGTF_RATE"> {
  if (input.amountMinor <= 0n) {
    return err("INVALID_AMOUNT");
  }
  if (
    !Number.isSafeInteger(input.igtfRatePercent) ||
    input.igtfRatePercent < 0 ||
    input.igtfRatePercent > 100
  ) {
    return err("INVALID_IGTF_RATE");
  }

  // Foreign currency in Venezuela = USD (VES is local currency)
  const applies = input.specialTaxpayer && input.currency === "USD" && input.igtfRatePercent > 0;
  if (!applies) {
    return ok({
      igtfRatePercent: 0,
      igtfAmountMinor: 0n,
      totalChargedMinor: input.amountMinor,
    });
  }

  const igtfAmountMinor = divRoundHalfAwayFromZero(
    input.amountMinor * BigInt(input.igtfRatePercent),
    100n,
  );
  return ok({
    igtfRatePercent: input.igtfRatePercent,
    igtfAmountMinor,
    totalChargedMinor: input.amountMinor + igtfAmountMinor,
  });
}

/**
 * Converts a receipt or payment's applied amount (EXCLUDING IGTF) into the target document's currency
 * using the receipt/payment's own frozen exchange rate (ADR-005).
 * No exchange-difference entry is recorded.
 */
export function calculateAppliedToDocumentMinor(input: {
  readonly amountMinor: bigint;
  readonly settlementCurrency: DocumentCurrency;
  readonly documentCurrency: DocumentCurrency;
  readonly frozenRate: Rate;
}): Result<bigint, "INVALID_AMOUNT" | "MONEY_OVERFLOW" | "ZERO_APPLIED_AMOUNT"> {
  if (input.amountMinor <= 0n) {
    return err("INVALID_AMOUNT");
  }

  if (input.settlementCurrency === input.documentCurrency) {
    return ok(input.amountMinor);
  }

  const moneyRes = createMoney(Number(input.amountMinor), input.settlementCurrency);
  if (!moneyRes.ok) {
    return err("MONEY_OVERFLOW");
  }
  const converted = convertMoney(moneyRes.value, input.documentCurrency, input.frozenRate);
  if (!converted.ok) {
    return err("MONEY_OVERFLOW");
  }

  const applied = BigInt(converted.value.amountMinor);
  if (applied <= 0n) {
    return err("ZERO_APPLIED_AMOUNT");
  }
  return ok(applied);
}

/**
 * Validates that a settlement does not exceed the remaining outstanding balance (prevents overpayment).
 */
export function applySettlementToBalance(
  outstandingBalanceMinor: bigint,
  appliedToDocumentMinor: bigint,
): Result<{ readonly nextOutstandingBalanceMinor: bigint }, "ZERO_APPLIED_AMOUNT" | "OVERPAYMENT"> {
  if (appliedToDocumentMinor <= 0n) {
    return err("ZERO_APPLIED_AMOUNT");
  }
  if (appliedToDocumentMinor > outstandingBalanceMinor) {
    return err("OVERPAYMENT");
  }
  return ok({
    nextOutstandingBalanceMinor: outstandingBalanceMinor - appliedToDocumentMinor,
  });
}
