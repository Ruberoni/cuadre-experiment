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
  divRoundHalfAwayFromZero,
  invalid,
  isValidIsoDate,
  type Ok,
  ok,
  type Result,
  todayVenezuelaIsoDate,
  type ValidationFailure,
  type ValidationIssue,
  validateQuantityMilli,
} from "@cuadre/shared-kernel";

export type PurchaseOrderLine = {
  readonly id: string;
  readonly lineNumber: number;
  readonly productId: string;
  readonly productSku: string;
  readonly productName: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
  readonly quantityMilli: bigint;
  readonly unitCostMinor: bigint;
  readonly lineSubtotalMinor: bigint;
};

export type PurchaseOrder = {
  readonly id: string;
  readonly orderNumber: string;
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly status: DocumentStatus;
  readonly closedByGoodsReceiptId: string | null;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly subtotalMinor: bigint;
  readonly ivaTotalMinor: bigint;
  readonly totalMinor: bigint;
  readonly notes: string | null;
  readonly lines: readonly PurchaseOrderLine[];
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type GoodsReceiptLine = {
  readonly id: string;
  readonly purchaseOrderLineId: string;
  readonly lineNumber: number;
  readonly productId: string;
  readonly productSku: string;
  readonly productName: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
  readonly orderedQuantityMilli: bigint;
  readonly receivedQuantityMilli: bigint;
  readonly unitCostMinor: bigint;
  readonly lineSubtotalMinor: bigint;
};

export type GoodsReceipt = {
  readonly id: string;
  readonly receiptNumber: string;
  readonly purchaseOrderId: string;
  readonly purchaseOrderNumber: string;
  readonly supplierId: string;
  readonly supplierLegalName: string;
  readonly supplierRif: string;
  readonly currency: DocumentCurrency;
  readonly documentDate: string;
  readonly supplierInvoiceNumber: string;
  readonly controlNumber: string;
  readonly status: DocumentStatus;
  readonly exchangeRateId: string | null;
  readonly frozenRateScaled: bigint | null;
  readonly frozenRateDate: string | null;
  readonly subtotalMinor: bigint;
  readonly ivaTotalMinor: bigint;
  readonly totalMinor: bigint;
  readonly outstandingBalanceMinor: bigint;
  readonly notes: string | null;
  readonly lines: readonly GoodsReceiptLine[];
  readonly issuedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type DocumentTotals = {
  readonly subtotalMinor: bigint;
  readonly baseGeneralMinor: bigint;
  readonly ivaGeneralMinor: bigint;
  readonly baseReducedMinor: bigint;
  readonly ivaReducedMinor: bigint;
  readonly baseExemptMinor: bigint;
  readonly ivaTotalMinor: bigint;
  readonly totalMinor: bigint;
};

/**
 * Computes IVA on the taxable base per rate (ADR-005), NOT line-by-line.
 */
export function calculateDocumentTotals(
  lines: readonly { readonly lineSubtotalMinor: bigint; readonly ivaRate: IvaRate }[],
): DocumentTotals {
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

export function validateDocumentDate(
  documentDate: string,
  today: string = todayVenezuelaIsoDate(),
): Result<string, "INVALID_DATE" | "FUTURE_DOCUMENT_DATE"> {
  const trimmed = documentDate.trim();
  if (!isValidIsoDate(trimmed)) {
    return { ok: false, error: "INVALID_DATE" };
  }
  if (compareIsoDates(trimmed, today) > 0) {
    return { ok: false, error: "FUTURE_DOCUMENT_DATE" };
  }
  return ok(trimmed);
}

export type ProductSnapshot = {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly ivaRate: IvaRate;
};

export type ValidatedPoLine = Omit<PurchaseOrderLine, "id">;

export function validatePurchaseOrderLines(
  rawLines: readonly {
    readonly productId: string;
    readonly quantityMilli: number;
    readonly unitCostMinor: number;
  }[],
  productsById: ReadonlyMap<string, ProductSnapshot>,
):
  | Ok<{ lines: readonly ValidatedPoLine[]; totals: DocumentTotals }>
  | ValidationFailure<string, string> {
  const issues: ValidationIssue<string, string>[] = [];

  if (rawLines.length === 0) {
    issues.push({ field: "lines", code: "AT_LEAST_ONE_LINE" });
    return invalid(issues);
  }

  const validatedLines: ValidatedPoLine[] = [];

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

    if (!Number.isSafeInteger(raw.unitCostMinor) || raw.unitCostMinor <= 0) {
      issues.push({ field: `lines.${idx}.unitCostMinor`, code: "COST_MUST_BE_POSITIVE" });
    }

    if (issues.length === 0) {
      const quantityMilli = BigInt(raw.quantityMilli);
      const unitCostMinor = BigInt(raw.unitCostMinor);
      const lineSubtotalMinor = computeLineSubtotalMinor(unitCostMinor, quantityMilli);
      validatedLines.push({
        lineNumber: idx + 1,
        productId: product.id,
        productSku: product.sku,
        productName: product.name,
        unitOfMeasure: product.unitOfMeasure,
        ivaRate: product.ivaRate,
        quantityMilli,
        unitCostMinor,
        lineSubtotalMinor,
      });
    }
  });

  if (issues.length > 0) {
    return invalid(issues);
  }

  return ok({
    lines: validatedLines,
    totals: calculateDocumentTotals(validatedLines),
  });
}

export type ValidatedGrLine = Omit<GoodsReceiptLine, "id">;

export function validateGoodsReceiptLines(
  rawLines: readonly {
    readonly purchaseOrderLineId: string;
    readonly receivedQuantityMilli: number;
    readonly unitCostMinor: number;
  }[],
  poLines: readonly PurchaseOrderLine[],
):
  | Result<{ lines: readonly ValidatedGrLine[]; totals: DocumentTotals }, never>
  | ValidationFailure<string, string> {
  const issues: ValidationIssue<string, string>[] = [];

  if (rawLines.length === 0) {
    issues.push({ field: "lines", code: "AT_LEAST_ONE_LINE" });
    return invalid(issues);
  }

  const poLinesById = new Map(poLines.map((l) => [l.id, l]));
  const seenPoLineIds = new Set<string>();
  const validatedLines: ValidatedGrLine[] = [];
  let hasPositiveReceived = false;

  rawLines.forEach((raw, idx) => {
    const poLine = poLinesById.get(raw.purchaseOrderLineId);
    if (!poLine) {
      issues.push({ field: `lines.${idx}.purchaseOrderLineId`, code: "INVALID_PO_LINE" });
      return;
    }

    if (seenPoLineIds.has(raw.purchaseOrderLineId)) {
      issues.push({ field: `lines.${idx}.purchaseOrderLineId`, code: "DUPLICATE_PO_LINE" });
      return;
    }
    seenPoLineIds.add(raw.purchaseOrderLineId);

    if (!Number.isSafeInteger(raw.receivedQuantityMilli)) {
      issues.push({ field: `lines.${idx}.receivedQuantityMilli`, code: "INVALID_QUANTITY" });
    } else {
      const qtyMilli = BigInt(raw.receivedQuantityMilli);
      const qtyCheck = validateQuantityMilli(
        qtyMilli,
        unitOfMeasureAllowsDecimals(poLine.unitOfMeasure),
        { allowZero: true },
      );
      if (!qtyCheck.ok) {
        issues.push({ field: `lines.${idx}.receivedQuantityMilli`, code: qtyCheck.error });
      } else if (qtyMilli > poLine.quantityMilli) {
        issues.push({
          field: `lines.${idx}.receivedQuantityMilli`,
          code: "EXCEEDS_ORDERED_QUANTITY",
        });
      } else if (qtyMilli > 0n) {
        hasPositiveReceived = true;
      }
    }

    if (!Number.isSafeInteger(raw.unitCostMinor) || raw.unitCostMinor <= 0) {
      issues.push({ field: `lines.${idx}.unitCostMinor`, code: "COST_MUST_BE_POSITIVE" });
    }

    if (issues.length === 0) {
      const receivedQuantityMilli = BigInt(raw.receivedQuantityMilli);
      const unitCostMinor = BigInt(raw.unitCostMinor);
      const lineSubtotalMinor = computeLineSubtotalMinor(unitCostMinor, receivedQuantityMilli);
      validatedLines.push({
        purchaseOrderLineId: poLine.id,
        lineNumber: idx + 1,
        productId: poLine.productId,
        productSku: poLine.productSku,
        productName: poLine.productName,
        unitOfMeasure: poLine.unitOfMeasure,
        ivaRate: poLine.ivaRate,
        orderedQuantityMilli: poLine.quantityMilli,
        receivedQuantityMilli,
        unitCostMinor,
        lineSubtotalMinor,
      });
    }
  });

  if (issues.length === 0 && !hasPositiveReceived) {
    issues.push({ field: "lines", code: "MUST_RECEIVE_POSITIVE_QUANTITY" });
  }

  if (issues.length > 0) {
    return invalid(issues);
  }

  return ok({
    lines: validatedLines,
    totals: calculateDocumentTotals(validatedLines),
  });
}
