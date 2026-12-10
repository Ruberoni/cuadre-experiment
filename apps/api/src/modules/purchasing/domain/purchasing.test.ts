import { describe, expect, it } from "vitest";
import {
  calculateDocumentTotals,
  type ProductSnapshot,
  type PurchaseOrderLine,
  validateDocumentDate,
  validateGoodsReceiptLines,
  validatePurchaseOrderLines,
} from "./purchasing.ts";

describe("purchasing domain rules (ADR-005, ADR-013)", () => {
  it("computes IVA on the taxable base per rate, not line by line", () => {
    // Two GENERAL (16%) lines of $0.03 (3 minor) each:
    // Line-by-line would be round(3*16/100)=0 + round(3*16/100)=0 => 0
    // Taxable-base per rate: base = 6, round(6*16/100) = round(0.96) = 1 minor!
    const totals = calculateDocumentTotals([
      { lineSubtotalMinor: 3n, ivaRate: "GENERAL" },
      { lineSubtotalMinor: 3n, ivaRate: "GENERAL" },
      { lineSubtotalMinor: 100n, ivaRate: "REDUCED" },
      { lineSubtotalMinor: 250n, ivaRate: "EXEMPT" },
    ]);

    expect(totals.baseGeneralMinor).toBe(6n);
    expect(totals.ivaGeneralMinor).toBe(1n);
    expect(totals.baseReducedMinor).toBe(100n);
    expect(totals.ivaReducedMinor).toBe(8n);
    expect(totals.baseExemptMinor).toBe(250n);
    expect(totals.subtotalMinor).toBe(356n);
    expect(totals.ivaTotalMinor).toBe(9n);
    expect(totals.totalMinor).toBe(365n);
  });

  it("rejects future DocumentDate and accepts past or today", () => {
    const today = "2026-06-10";
    expect(validateDocumentDate("2026-06-09", today)).toEqual({ ok: true, value: "2026-06-09" });
    expect(validateDocumentDate("2026-06-10", today)).toEqual({ ok: true, value: "2026-06-10" });
    expect(validateDocumentDate("2026-06-11", today)).toEqual({
      ok: false,
      error: "FUTURE_DOCUMENT_DATE",
    });
  });

  it("enforces UoM quantity rules on purchase order lines", () => {
    const unitProduct: ProductSnapshot = {
      id: "00000000-0000-0000-0000-000000000001",
      sku: "HAR-001",
      name: "Harina",
      unitOfMeasure: "UNIT",
      ivaRate: "EXEMPT",
    };
    const kgProduct: ProductSnapshot = {
      id: "00000000-0000-0000-0000-000000000002",
      sku: "ARR-001",
      name: "Arroz",
      unitOfMeasure: "KILOGRAM",
      ivaRate: "EXEMPT",
    };
    const map = new Map([
      [unitProduct.id, unitProduct],
      [kgProduct.id, kgProduct],
    ]);

    // Reject fractional quantity for UNIT
    const badUnit = validatePurchaseOrderLines(
      [{ productId: unitProduct.id, quantityMilli: 1500, unitCostMinor: 100 }],
      map,
    );
    expect(badUnit.ok).toBe(false);
    if (!badUnit.ok) {
      expect(badUnit.issues).toContainEqual({
        field: "lines.0.quantityMilli",
        code: "DECIMALS_NOT_ALLOWED",
      });
    }

    // Accept fractional quantity (3 decimals) for KILOGRAM
    const goodKg = validatePurchaseOrderLines(
      [{ productId: kgProduct.id, quantityMilli: 2375, unitCostMinor: 200 }],
      map,
    );
    expect(goodKg.ok).toBe(true);
    if (goodKg.ok) {
      expect(goodKg.value.totals.subtotalMinor).toBe(475n);
    }
  });

  it("allows receiving less than ordered on Goods Receipt, rejects exceeding ordered or all-zero", () => {
    const poLine: PurchaseOrderLine = {
      id: "00000000-0000-0000-0000-000000000010",
      lineNumber: 1,
      productId: "00000000-0000-0000-0000-000000000001",
      productSku: "HAR-001",
      productName: "Harina",
      unitOfMeasure: "UNIT",
      ivaRate: "GENERAL",
      quantityMilli: 10_000n,
      unitCostMinor: 500n,
      lineSubtotalMinor: 5000n,
    };

    const partial = validateGoodsReceiptLines(
      [{ purchaseOrderLineId: poLine.id, receivedQuantityMilli: 7_000, unitCostMinor: 550 }],
      [poLine],
    );
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.value.totals.subtotalMinor).toBe(3850n);
    }

    const over = validateGoodsReceiptLines(
      [{ purchaseOrderLineId: poLine.id, receivedQuantityMilli: 11_000, unitCostMinor: 500 }],
      [poLine],
    );
    expect(over.ok).toBe(false);

    const allZero = validateGoodsReceiptLines(
      [{ purchaseOrderLineId: poLine.id, receivedQuantityMilli: 0, unitCostMinor: 500 }],
      [poLine],
    );
    expect(allZero.ok).toBe(false);
  });
});
