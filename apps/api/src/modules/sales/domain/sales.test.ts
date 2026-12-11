import type { IvaRate } from "@cuadre/contracts";
import {
  computeLineSubtotalMinor,
  convertUsdToVes,
  createMoney,
  createRateFromScaled,
  divRoundHalfAwayFromZero,
  parseRate,
} from "@cuadre/shared-kernel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  calculateTaxTotals,
  formatInvoiceNumber,
  priceInvoiceFromSalesOrder,
  type SalesOrderLine,
  type SalesProductSnapshot,
  validateSalesDocumentDate,
  validateSalesOrderLines,
} from "./sales.ts";

describe("sales domain (ADR-005, ADR-013)", () => {
  it("computes IVA on the taxable base per rate, NOT line by line", () => {
    // 3 lines at GENERAL 16% of $0.03 each:
    // Per line: round(3 * 0.16) = round(0.48) = 0 -> sum = 0 cents!
    // Per rate base: base = 9 cents -> round(9 * 0.16) = round(1.44) = 1 cent!
    // Even clearer: 3 lines of $0.04 each:
    // Per line: round(4 * 0.16) = round(0.64) = 1 -> sum = 3 cents.
    // Per rate base: base = 12 cents -> round(12 * 0.16) = round(1.92) = 2 cents!
    const totals = calculateTaxTotals([
      { lineSubtotalMinor: 4n, ivaRate: "GENERAL" },
      { lineSubtotalMinor: 4n, ivaRate: "GENERAL" },
      { lineSubtotalMinor: 4n, ivaRate: "GENERAL" },
    ]);
    expect(totals.baseGeneralMinor).toBe(12n);
    expect(totals.ivaGeneralMinor).toBe(2n);
    expect(totals.ivaTotalMinor).toBe(2n);
    expect(totals.totalMinor).toBe(14n);
  });

  it("computes mixed GENERAL (16%), REDUCED (8%), and EXEMPT (0%) bases independently", () => {
    const totals = calculateTaxTotals([
      { lineSubtotalMinor: 10_000n, ivaRate: "GENERAL" }, // $100.00 -> IVA $16.00
      { lineSubtotalMinor: 5_000n, ivaRate: "REDUCED" }, // $50.00 -> IVA $4.00
      { lineSubtotalMinor: 2_500n, ivaRate: "EXEMPT" }, // $25.00 -> IVA $0.00
    ]);
    expect(totals.subtotalMinor).toBe(17_500n);
    expect(totals.baseGeneralMinor).toBe(10_000n);
    expect(totals.ivaGeneralMinor).toBe(1_600n);
    expect(totals.baseReducedMinor).toBe(5_000n);
    expect(totals.ivaReducedMinor).toBe(400n);
    expect(totals.baseExemptMinor).toBe(2_500n);
    expect(totals.ivaTotalMinor).toBe(2_000n);
    expect(totals.totalMinor).toBe(19_500n);
  });

  it("defaults unit price from product salePriceMinor and allows per-line override", () => {
    const products = new Map<string, SalesProductSnapshot>([
      [
        "p-unit",
        {
          id: "p-unit",
          sku: "CAF-001",
          name: "Café",
          unitOfMeasure: "UNIT",
          ivaRate: "GENERAL",
          salePriceMinor: 650,
        },
      ],
      [
        "p-kg",
        {
          id: "p-kg",
          sku: "ARR-001",
          name: "Arroz",
          unitOfMeasure: "KILOGRAM",
          ivaRate: "EXEMPT",
          salePriceMinor: 160,
        },
      ],
    ]);

    const res = validateSalesOrderLines(
      [
        { productId: "p-unit", quantityMilli: 2_000 }, // uses default $6.50 -> $13.00
        { productId: "p-kg", quantityMilli: 2_500, unitPriceUsdMinor: 200 }, // override $2.00 -> $5.00
      ],
      products,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.lines[0]?.unitPriceUsdMinor).toBe(650n);
    expect(res.value.lines[0]?.lineSubtotalUsdMinor).toBe(1_300n);
    expect(res.value.lines[1]?.unitPriceUsdMinor).toBe(200n);
    expect(res.value.lines[1]?.lineSubtotalUsdMinor).toBe(500n);
    expect(res.value.totals.subtotalMinor).toBe(1_800n);
    expect(res.value.totals.ivaTotalMinor).toBe(208n); // 16% of $13.00 = $2.08
    expect(res.value.totals.totalMinor).toBe(2_008n);
  });

  it("rejects fractional quantity for whole-number UoM and future document dates", () => {
    const products = new Map<string, SalesProductSnapshot>([
      [
        "p-unit",
        {
          id: "p-unit",
          sku: "CAF-001",
          name: "Café",
          unitOfMeasure: "UNIT",
          ivaRate: "GENERAL",
          salePriceMinor: 650,
        },
      ],
    ]);
    const res = validateSalesOrderLines([{ productId: "p-unit", quantityMilli: 1_500 }], products);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.issues).toContainEqual({
        field: "lines.0.quantityMilli",
        code: "DECIMALS_NOT_ALLOWED",
      });
    }

    expect(validateSalesDocumentDate("2026-12-12", "2026-12-11")).toEqual({
      ok: false,
      error: "FUTURE_DOCUMENT_DATE",
    });
    expect(validateSalesDocumentDate("2026-12-11", "2026-12-11")).toEqual({
      ok: true,
      value: "2026-12-11",
    });
  });

  it("VES invoice converts each line's USD unit price at frozen rate then multiplies by quantity", () => {
    // Unit price $1.01, rate 36.12345678:
    // unitPriceVes = round(101 * 36.12345678) = round(3648.46913478) = 3648 (Bs. 36,48)
    // qty = 10 units -> lineSubtotal = 3648 * 10 = 36480 (Bs. 364,80)
    // (Whereas converting line total directly would be round(1010 * 36.12345678) = 36485 -> Bs. 364,85 != 10 * 36,48!)
    const rateRes = parseRate("36.12345678");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    const soLines: SalesOrderLine[] = [
      {
        id: "sol-1",
        lineNumber: 1,
        productId: "p-1",
        productSku: "CAF-001",
        productName: "Café",
        unitOfMeasure: "UNIT",
        ivaRate: "GENERAL",
        quantityMilli: 10_000n,
        unitPriceUsdMinor: 101n,
        lineSubtotalUsdMinor: 1_010n,
      },
    ];

    const priced = priceInvoiceFromSalesOrder(soLines, "VES", rateRes.value);
    expect(priced.ok).toBe(true);
    if (!priced.ok) return;
    expect(priced.value.lines[0]?.unitPriceMinor).toBe(3_648n);
    expect(priced.value.lines[0]?.lineSubtotalMinor).toBe(36_480n);
    expect(priced.value.totals.subtotalMinor).toBe(36_480n);
    expect(priced.value.totals.ivaGeneralMinor).toBe(5_837n); // round(36480 * 16 / 100) = round(5836.8) = 5837
    expect(priced.value.totals.totalMinor).toBe(42_317n);
    expect(priced.value.vesEquivalent.vesEquivalentTotalMinor).toBeNull();
  });

  it("USD invoice computes VES equivalent on totals at frozen rate", () => {
    const rateRes = parseRate("40.00000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    const soLines: SalesOrderLine[] = [
      {
        id: "sol-1",
        lineNumber: 1,
        productId: "p-1",
        productSku: "CAF-001",
        productName: "Café",
        unitOfMeasure: "UNIT",
        ivaRate: "GENERAL",
        quantityMilli: 5_000n,
        unitPriceUsdMinor: 1_000n, // $10.00 x 5 = $50.00 + 16% ($8.00) = $58.00
        lineSubtotalUsdMinor: 5_000n,
      },
    ];

    const priced = priceInvoiceFromSalesOrder(soLines, "USD", rateRes.value);
    expect(priced.ok).toBe(true);
    if (!priced.ok) return;
    expect(priced.value.totals.subtotalMinor).toBe(5_000n);
    expect(priced.value.totals.ivaTotalMinor).toBe(800n);
    expect(priced.value.totals.totalMinor).toBe(5_800n);
    expect(priced.value.vesEquivalent.vesEquivalentSubtotalMinor).toBe(200_000n); // Bs. 2.000,00
    expect(priced.value.vesEquivalent.vesEquivalentIvaTotalMinor).toBe(32_000n); // Bs. 320,00
    expect(priced.value.vesEquivalent.vesEquivalentTotalMinor).toBe(232_000n); // Bs. 2.320,00
  });

  it("formats invoice numbers with 8 zero-padded digits", () => {
    expect(formatInvoiceNumber(1n)).toBe("00000001");
    expect(formatInvoiceNumber(42n)).toBe("00000042");
    expect(formatInvoiceNumber(99_999_999n)).toBe("99999999");
  });

  it("property: IVA is always computed on grouped taxable base per rate with half-away-from-zero rounding", () => {
    const lineArb = fc.record({
      lineSubtotalMinor: fc.bigInt({ min: 1n, max: 10_000_000n }),
      ivaRate: fc.constantFrom<IvaRate>("GENERAL", "REDUCED", "EXEMPT"),
    });

    fc.assert(
      fc.property(fc.array(lineArb, { minLength: 1, maxLength: 25 }), (lines) => {
        const totals = calculateTaxTotals(lines);

        const expectedGeneralBase = lines
          .filter((l) => l.ivaRate === "GENERAL")
          .reduce((acc, l) => acc + l.lineSubtotalMinor, 0n);
        const expectedReducedBase = lines
          .filter((l) => l.ivaRate === "REDUCED")
          .reduce((acc, l) => acc + l.lineSubtotalMinor, 0n);
        const expectedExemptBase = lines
          .filter((l) => l.ivaRate === "EXEMPT")
          .reduce((acc, l) => acc + l.lineSubtotalMinor, 0n);

        expect(totals.baseGeneralMinor).toBe(expectedGeneralBase);
        expect(totals.baseReducedMinor).toBe(expectedReducedBase);
        expect(totals.baseExemptMinor).toBe(expectedExemptBase);
        expect(totals.subtotalMinor).toBe(
          expectedGeneralBase + expectedReducedBase + expectedExemptBase,
        );
        expect(totals.ivaGeneralMinor).toBe(
          divRoundHalfAwayFromZero(expectedGeneralBase * 16n, 100n),
        );
        expect(totals.ivaReducedMinor).toBe(
          divRoundHalfAwayFromZero(expectedReducedBase * 8n, 100n),
        );
        expect(totals.ivaTotalMinor).toBe(totals.ivaGeneralMinor + totals.ivaReducedMinor);
        expect(totals.totalMinor).toBe(totals.subtotalMinor + totals.ivaTotalMinor);
      }),
    );
  });

  it("property: VES invoice unit price conversion always satisfies qty * unitPriceVes == lineSubtotal", () => {
    const soLineArb = fc.record({
      unitPriceUsdMinor: fc.bigInt({ min: 1n, max: 500_000n }),
      quantityMilli: fc.bigInt({ min: 1n, max: 500_000n }),
      ivaRate: fc.constantFrom<IvaRate>("GENERAL", "REDUCED", "EXEMPT"),
    });
    const rateArb = fc.bigInt({ min: 100_000_000n, max: 50_000_000_000n }); // 1.0 to 500.0 VES/USD

    fc.assert(
      fc.property(
        fc.array(soLineArb, { minLength: 1, maxLength: 10 }),
        rateArb,
        (rawLines, scaled) => {
          const rateRes = createRateFromScaled(scaled);
          expect(rateRes.ok).toBe(true);
          if (!rateRes.ok) return;

          const soLines: SalesOrderLine[] = rawLines.map((l, idx) => ({
            id: `sol-${idx}`,
            lineNumber: idx + 1,
            productId: `p-${idx}`,
            productSku: `SKU-${idx}`,
            productName: `Product ${idx}`,
            unitOfMeasure: "KILOGRAM",
            ivaRate: l.ivaRate,
            quantityMilli: l.quantityMilli,
            unitPriceUsdMinor: l.unitPriceUsdMinor,
            lineSubtotalUsdMinor: computeLineSubtotalMinor(l.unitPriceUsdMinor, l.quantityMilli),
          }));

          const vesPriced = priceInvoiceFromSalesOrder(soLines, "VES", rateRes.value);
          expect(vesPriced.ok).toBe(true);
          if (!vesPriced.ok) return;

          for (let i = 0; i < soLines.length; i++) {
            const orig = soLines[i];
            const pricedLine = vesPriced.value.lines[i];
            if (!orig || !pricedLine) continue;

            const usdMoney = createMoney(Number(orig.unitPriceUsdMinor), "USD");
            expect(usdMoney.ok).toBe(true);
            if (!usdMoney.ok) continue;
            const expectedUnitVes = convertUsdToVes(usdMoney.value, rateRes.value);
            expect(expectedUnitVes.ok).toBe(true);
            if (!expectedUnitVes.ok) continue;

            expect(pricedLine.unitPriceMinor).toBe(BigInt(expectedUnitVes.value.amountMinor));
            expect(pricedLine.lineSubtotalMinor).toBe(
              computeLineSubtotalMinor(pricedLine.unitPriceMinor, orig.quantityMilli),
            );
          }

          // USD invoice VES equivalent is computed on totals at frozen rate
          const usdPriced = priceInvoiceFromSalesOrder(soLines, "USD", rateRes.value);
          expect(usdPriced.ok).toBe(true);
          if (!usdPriced.ok) return;
          const usdTotalMoney = createMoney(Number(usdPriced.value.totals.totalMinor), "USD");
          expect(usdTotalMoney.ok).toBe(true);
          if (!usdTotalMoney.ok) return;
          const expectedVesEq = convertUsdToVes(usdTotalMoney.value, rateRes.value);
          expect(expectedVesEq.ok).toBe(true);
          if (!expectedVesEq.ok) return;
          expect(usdPriced.value.vesEquivalent.vesEquivalentTotalMinor).toBe(
            BigInt(expectedVesEq.value.amountMinor),
          );
        },
      ),
    );
  });
});
