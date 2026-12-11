import {
  type DocumentCurrency,
  type DocumentStatus,
  IVA_RATE_PERCENT,
  type IvaRate,
  type UnitOfMeasure,
  unitOfMeasureAllowsDecimals,
} from "@cuadre/contracts";
import {
  compareIsoDates,
  computeLineSubtotalMinor,
  convertUsdToVes,
  createMoney,
  divRoundHalfAwayFromZero,
  err,
  invalid,
  isValidIsoDate,
  type Ok,
  ok,
  type Rate,
  type Result,
  todayVenezuelaIsoDate,
  type ValidationFailure,
  type ValidationIssue,
  validateQuantityMilli,
} from "@cuadre/shared-kernel";

export type SalesOrderLine = {
  readonly id: string;
  readonly lineNumber: number;
  readonly productId: string;
  readonly productSku: string;
  readonly productName: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
  readonly quantityMilli: bigint;
  readonly unitPriceUsdMinor: bigint;
  readonly lineSubtotalUsdMinor: bigint;
};

export type SalesOrder = {
  readonly id: string;
  readonly orderNumber: string;
  readonly customerId: string;
  readonly customerLegalName: string;
  readonly customerRif: string;
  readonly currency: "USD";
  readonly documentDate: string;
  readonly status: DocumentStatus;
  readonly invoicedByInvoiceId: string | null;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly subtotalUsdMinor: bigint;
  readonly baseGeneralUsdMinor: bigint;
  readonly ivaGeneralUsdMinor: bigint;
  readonly baseReducedUsdMinor: bigint;
  readonly ivaReducedUsdMinor: bigint;
  readonly baseExemptUsdMinor: bigint;
  readonly ivaTotalUsdMinor: bigint;
  readonly totalUsdMinor: bigint;
  readonly notes: string | null;
  readonly lines: readonly SalesOrderLine[];
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type InvoiceLine = {
  readonly id: string;
  readonly salesOrderLineId: string;
  readonly lineNumber: number;
  readonly productId: string;
  readonly productSku: string;
  readonly productName: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
  readonly quantityMilli: bigint;
  readonly unitPriceUsdMinor: bigint;
  readonly unitPriceMinor: bigint;
  readonly lineSubtotalMinor: bigint;
};

export type Invoice = {
  readonly id: string;
  readonly invoiceNumber: string | null;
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
  readonly status: DocumentStatus;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly subtotalMinor: bigint;
  readonly baseGeneralMinor: bigint;
  readonly ivaGeneralMinor: bigint;
  readonly baseReducedMinor: bigint;
  readonly ivaReducedMinor: bigint;
  readonly baseExemptMinor: bigint;
  readonly ivaTotalMinor: bigint;
  readonly totalMinor: bigint;
  readonly vesEquivalentSubtotalMinor: bigint | null;
  readonly vesEquivalentIvaTotalMinor: bigint | null;
  readonly vesEquivalentTotalMinor: bigint | null;
  readonly outstandingBalanceMinor: bigint;
  readonly notes: string | null;
  readonly lines: readonly InvoiceLine[];
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type TaxTotals = {
  readonly subtotalMinor: bigint;
  readonly baseGeneralMinor: bigint;
  readonly ivaGeneralMinor: bigint;
  readonly baseReducedMinor: bigint;
  readonly ivaReducedMinor: bigint;
  readonly baseExemptMinor: bigint;
  readonly ivaTotalMinor: bigint;
  readonly totalMinor: bigint;
};

export type VesEquivalentTotals = {
  readonly vesEquivalentSubtotalMinor: bigint | null;
  readonly vesEquivalentIvaTotalMinor: bigint | null;
  readonly vesEquivalentTotalMinor: bigint | null;
};

export const EMPTY_TAX_TOTALS: TaxTotals = {
  subtotalMinor: 0n,
  baseGeneralMinor: 0n,
  ivaGeneralMinor: 0n,
  baseReducedMinor: 0n,
  ivaReducedMinor: 0n,
  baseExemptMinor: 0n,
  ivaTotalMinor: 0n,
  totalMinor: 0n,
};

export const NULL_VES_EQUIVALENT: VesEquivalentTotals = {
  vesEquivalentSubtotalMinor: null,
  vesEquivalentIvaTotalMinor: null,
  vesEquivalentTotalMinor: null,
};

/**
 * Formats a sequential positive invoice counter into the 8-digit display format (`00000001`).
 */
export function formatInvoiceNumber(sequenceNumber: bigint): string {
  if (sequenceNumber <= 0n) {
    throw new RangeError("Invoice sequence number must be positive");
  }
  return sequenceNumber.toString().padStart(8, "0");
}

/**
 * Computes IVA on the taxable base per rate (ADR-005), NEVER line by line.
 */
export function calculateTaxTotals(
  lines: readonly { readonly lineSubtotalMinor: bigint; readonly ivaRate: IvaRate }[],
): TaxTotals {
  let baseGeneralMinor = 0n;
  let baseReducedMinor = 0n;
  let baseExemptMinor = 0n;

  for (const line of lines) {
    if (line.ivaRate === "GENERAL") {
      baseGeneralMinor += line.lineSubtotalMinor;
    } else if (line.ivaRate === "REDUCED") {
      baseReducedMinor += line.lineSubtotalMinor;
    } else {
      baseExemptMinor += line.lineSubtotalMinor;
    }
  }

  const ivaGeneralMinor = divRoundHalfAwayFromZero(
    baseGeneralMinor * BigInt(IVA_RATE_PERCENT.GENERAL),
    100n,
  );
  const ivaReducedMinor = divRoundHalfAwayFromZero(
    baseReducedMinor * BigInt(IVA_RATE_PERCENT.REDUCED),
    100n,
  );

  const subtotalMinor = baseGeneralMinor + baseReducedMinor + baseExemptMinor;
  const ivaTotalMinor = ivaGeneralMinor + ivaReducedMinor;
  const totalMinor = subtotalMinor + ivaTotalMinor;

  return {
    subtotalMinor,
    baseGeneralMinor,
    ivaGeneralMinor,
    baseReducedMinor,
    ivaReducedMinor,
    baseExemptMinor,
    ivaTotalMinor,
    totalMinor,
  };
}

export function validateSalesDocumentDate(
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

export type SalesProductSnapshot = {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
  readonly salePriceMinor: number;
};

export type ValidatedSalesOrderLine = Omit<SalesOrderLine, "id">;

export function validateSalesOrderLines(
  rawLines: readonly {
    readonly productId: string;
    readonly quantityMilli: number;
    readonly unitPriceUsdMinor?: number | undefined;
  }[],
  productsById: ReadonlyMap<string, SalesProductSnapshot>,
):
  | Ok<{ readonly lines: readonly ValidatedSalesOrderLine[]; readonly totals: TaxTotals }>
  | ValidationFailure<string, string> {
  const issues: ValidationIssue<string, string>[] = [];

  if (rawLines.length === 0) {
    issues.push({ field: "lines", code: "AT_LEAST_ONE_LINE" });
    return invalid(issues);
  }

  const validatedLines: ValidatedSalesOrderLine[] = [];

  rawLines.forEach((raw, idx) => {
    const product = productsById.get(raw.productId);
    if (!product) {
      issues.push({ field: `lines.${idx}.productId`, code: "PRODUCT_NOT_FOUND" });
      return;
    }

    if (!Number.isSafeInteger(raw.quantityMilli)) {
      issues.push({ field: `lines.${idx}.quantityMilli`, code: "INVALID_QUANTITY" });
    } else {
      const qtyCheck = validateQuantityMilli(
        BigInt(raw.quantityMilli),
        unitOfMeasureAllowsDecimals(product.unitOfMeasure),
      );
      if (!qtyCheck.ok) {
        issues.push({ field: `lines.${idx}.quantityMilli`, code: qtyCheck.error });
      }
    }

    const effectiveUnitPrice = raw.unitPriceUsdMinor ?? product.salePriceMinor;
    if (!Number.isSafeInteger(effectiveUnitPrice) || effectiveUnitPrice <= 0) {
      issues.push({ field: `lines.${idx}.unitPriceUsdMinor`, code: "PRICE_MUST_BE_POSITIVE" });
    }

    if (issues.length === 0) {
      const quantityMilli = BigInt(raw.quantityMilli);
      const unitPriceUsdMinor = BigInt(effectiveUnitPrice);
      const lineSubtotalUsdMinor = computeLineSubtotalMinor(unitPriceUsdMinor, quantityMilli);
      validatedLines.push({
        lineNumber: idx + 1,
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        unitOfMeasure: product.unitOfMeasure,
        ivaRate: product.ivaRate,
        quantityMilli,
        unitPriceUsdMinor,
        lineSubtotalUsdMinor,
      });
    }
  });

  if (issues.length > 0) {
    return invalid(issues);
  }

  const totals = calculateTaxTotals(
    validatedLines.map((l) => ({
      lineSubtotalMinor: l.lineSubtotalUsdMinor,
      ivaRate: l.ivaRate,
    })),
  );

  return ok({ lines: validatedLines, totals });
}

export type PricedInvoiceLine = Omit<InvoiceLine, "id">;

export type PricedInvoiceResult = {
  readonly lines: readonly PricedInvoiceLine[];
  readonly totals: TaxTotals;
  readonly vesEquivalent: VesEquivalentTotals;
};

function convertUsdMinorToVesMinor(usdMinor: bigint, rate: Rate): Result<bigint, "MONEY_OVERFLOW"> {
  const moneyRes = createMoney(Number(usdMinor), "USD");
  if (!moneyRes.ok) {
    return err("MONEY_OVERFLOW");
  }
  const converted = convertUsdToVes(moneyRes.value, rate);
  if (!converted.ok) {
    return err("MONEY_OVERFLOW");
  }
  return ok(BigInt(converted.value.amountMinor));
}

/**
 * Prices Invoice lines and totals according to ADR-005:
 * - USD invoice: lines stay in USD; when `rate` is provided (at issue time),
 *   VES equivalent is computed on totals at the frozen rate.
 * - VES invoice: converts each line's USD **unit price** at `rate` first,
 *   then multiplies by quantity so `quantity * unitPrice === lineSubtotal`.
 *   IVA is computed on the taxable base per rate, never per line.
 */
export function priceInvoiceFromSalesOrder(
  salesOrderLines: readonly SalesOrderLine[],
  currency: DocumentCurrency,
  rate: Rate | null,
): Result<PricedInvoiceResult, "MONEY_OVERFLOW"> {
  if (currency === "USD") {
    const lines: PricedInvoiceLine[] = salesOrderLines.map((l) => ({
      salesOrderLineId: l.id,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: l.quantityMilli,
      unitPriceUsdMinor: l.unitPriceUsdMinor,
      unitPriceMinor: l.unitPriceUsdMinor,
      lineSubtotalMinor: computeLineSubtotalMinor(l.unitPriceUsdMinor, l.quantityMilli),
    }));

    const totals = calculateTaxTotals(lines);

    if (!rate) {
      return ok({ lines, totals, vesEquivalent: NULL_VES_EQUIVALENT });
    }

    const eqSub = convertUsdMinorToVesMinor(totals.subtotalMinor, rate);
    if (!eqSub.ok) return eqSub;
    const eqIva = convertUsdMinorToVesMinor(totals.ivaTotalMinor, rate);
    if (!eqIva.ok) return eqIva;
    const eqTotal = convertUsdMinorToVesMinor(totals.totalMinor, rate);
    if (!eqTotal.ok) return eqTotal;

    return ok({
      lines,
      totals,
      vesEquivalent: {
        vesEquivalentSubtotalMinor: eqSub.value,
        vesEquivalentIvaTotalMinor: eqIva.value,
        vesEquivalentTotalMinor: eqTotal.value,
      },
    });
  }

  // VES invoice
  if (!rate) {
    const lines: PricedInvoiceLine[] = salesOrderLines.map((l) => ({
      salesOrderLineId: l.id,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: l.quantityMilli,
      unitPriceUsdMinor: l.unitPriceUsdMinor,
      unitPriceMinor: 0n,
      lineSubtotalMinor: 0n,
    }));
    return ok({
      lines,
      totals: EMPTY_TAX_TOTALS,
      vesEquivalent: NULL_VES_EQUIVALENT,
    });
  }

  const lines: PricedInvoiceLine[] = [];
  for (const l of salesOrderLines) {
    const unitVesRes = convertUsdMinorToVesMinor(l.unitPriceUsdMinor, rate);
    if (!unitVesRes.ok) return unitVesRes;
    const lineSubtotalMinor = computeLineSubtotalMinor(unitVesRes.value, l.quantityMilli);
    lines.push({
      salesOrderLineId: l.id,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: l.quantityMilli,
      unitPriceUsdMinor: l.unitPriceUsdMinor,
      unitPriceMinor: unitVesRes.value,
      lineSubtotalMinor,
    });
  }

  const totals = calculateTaxTotals(lines);
  return ok({
    lines,
    totals,
    vesEquivalent: NULL_VES_EQUIVALENT,
  });
}
