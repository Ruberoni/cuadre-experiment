import type { DocumentCurrency } from "@cuadre/contracts";
import { createRateFromScaled, divRoundHalfAwayFromZero, parseRate } from "@cuadre/shared-kernel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  applySettlementToBalance,
  calculateAppliedToDocumentMinor,
  calculateReceiptIgtf,
  validateBillingDocumentDate,
} from "./billing.ts";

describe("billing domain — IGTF & settlement invariants (ADR-005, ADR-006)", () => {
  it("matches ADR-006 example: $100.00 USD invoice settled in USD -> customer pays $103.00, $100.00 applied, $3.00 IGTF", () => {
    const igtf = calculateReceiptIgtf({
      amountMinor: 10_000n,
      currency: "USD",
      specialTaxpayer: true,
      igtfRatePercent: 3,
    });
    expect(igtf).toEqual({
      ok: true,
      value: {
        igtfRatePercent: 3,
        igtfAmountMinor: 300n,
        totalChargedMinor: 10_300n,
      },
    });

    const rateRes = parseRate("40.00000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    const applied = calculateAppliedToDocumentMinor({
      amountMinor: 10_000n,
      settlementCurrency: "USD",
      documentCurrency: "USD",
      frozenRate: rateRes.value,
    });
    expect(applied).toEqual({ ok: true, value: 10_000n });

    // Balance drops by $100.00 (not $103.00!)
    const nextBalance = applySettlementToBalance(10_000n, 10_000n);
    expect(nextBalance).toEqual({ ok: true, value: { nextOutstandingBalanceMinor: 0n } });
  });

  it("charges zero IGTF when settling a USD invoice in VES (local currency)", () => {
    const igtf = calculateReceiptIgtf({
      amountMinor: 400_000n, // Bs. 4.000,00
      currency: "VES",
      specialTaxpayer: true,
      igtfRatePercent: 3,
    });
    expect(igtf).toEqual({
      ok: true,
      value: {
        igtfRatePercent: 0,
        igtfAmountMinor: 0n,
        totalChargedMinor: 400_000n,
      },
    });

    const rateRes = parseRate("40.00000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    const applied = calculateAppliedToDocumentMinor({
      amountMinor: 400_000n,
      settlementCurrency: "VES",
      documentCurrency: "USD",
      frozenRate: rateRes.value,
    });
    expect(applied).toEqual({ ok: true, value: 10_000n });
  });

  it("charges 3% IGTF when settling a VES invoice in USD, and applies only base USD converted at frozen rate", () => {
    const rateRes = parseRate("40.00000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    // Customer settles Bs. 4.000,00 invoice using $100.00 USD -> hands over $103.00 USD
    const igtf = calculateReceiptIgtf({
      amountMinor: 10_000n,
      currency: "USD",
      specialTaxpayer: true,
      igtfRatePercent: 3,
    });
    expect(igtf.ok).toBe(true);
    if (!igtf.ok) return;
    expect(igtf.value.igtfAmountMinor).toBe(300n);
    expect(igtf.value.totalChargedMinor).toBe(10_300n);

    // Only $100.00 (not $103.00) converts to Bs. 4.000,00
    const applied = calculateAppliedToDocumentMinor({
      amountMinor: 10_000n,
      settlementCurrency: "USD",
      documentCurrency: "VES",
      frozenRate: rateRes.value,
    });
    expect(applied).toEqual({ ok: true, value: 400_000n });
  });

  it("rejects overpayment and future dates", () => {
    expect(applySettlementToBalance(5_000n, 5_001n)).toEqual({
      ok: false,
      error: "OVERPAYMENT",
    });
    expect(applySettlementToBalance(0n, 1n)).toEqual({
      ok: false,
      error: "OVERPAYMENT",
    });
    expect(validateBillingDocumentDate("2026-12-12", "2026-12-11")).toEqual({
      ok: false,
      error: "FUTURE_DOCUMENT_DATE",
    });
  });

  it("property: IGTF 3% is charged ONLY on USD receipts for SpecialTaxpayer, strictly on top, never reducing balance", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 100_000_000n }),
        fc.constantFrom<DocumentCurrency>("USD", "VES"),
        fc.constantFrom<DocumentCurrency>("USD", "VES"),
        fc.boolean(),
        fc.bigInt({ min: 100_000_000n, max: 50_000_000_000n }),
        (amountMinor, receiptCurrency, invoiceCurrency, specialTaxpayer, rateScaled) => {
          const igtfRes = calculateReceiptIgtf({
            amountMinor,
            currency: receiptCurrency,
            specialTaxpayer,
            igtfRatePercent: 3,
          });
          expect(igtfRes.ok).toBe(true);
          if (!igtfRes.ok) return;

          if (specialTaxpayer && receiptCurrency === "USD") {
            const expectedIgtf = divRoundHalfAwayFromZero(amountMinor * 3n, 100n);
            expect(igtfRes.value.igtfRatePercent).toBe(3);
            expect(igtfRes.value.igtfAmountMinor).toBe(expectedIgtf);
            expect(igtfRes.value.totalChargedMinor).toBe(amountMinor + expectedIgtf);
          } else {
            expect(igtfRes.value.igtfRatePercent).toBe(0);
            expect(igtfRes.value.igtfAmountMinor).toBe(0n);
            expect(igtfRes.value.totalChargedMinor).toBe(amountMinor);
          }

          // Applied amount to invoice never includes IGTF
          const rateRes = createRateFromScaled(rateScaled);
          expect(rateRes.ok).toBe(true);
          if (!rateRes.ok) return;

          const appliedRes = calculateAppliedToDocumentMinor({
            amountMinor,
            settlementCurrency: receiptCurrency,
            documentCurrency: invoiceCurrency,
            frozenRate: rateRes.value,
          });
          if (receiptCurrency === invoiceCurrency) {
            expect(appliedRes).toEqual({ ok: true, value: amountMinor });
          } else if (appliedRes.ok) {
            expect(appliedRes.value).toBeGreaterThan(0n);
          }
        },
      ),
    );
  });

  it("property: sequence of valid partial settlements keeps balance non-negative and rejects any overpayment", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: 1n, max: 10_000_000n }),
        fc.array(fc.bigInt({ min: 1n, max: 5_000_000n }), { minLength: 1, maxLength: 20 }),
        (initialTotal, attempts) => {
          let balance = initialTotal;
          let settled = 0n;

          for (const applied of attempts) {
            const res = applySettlementToBalance(balance, applied);
            if (applied > balance) {
              expect(res).toEqual({ ok: false, error: "OVERPAYMENT" });
            } else {
              expect(res.ok).toBe(true);
              if (!res.ok) return;
              balance = res.value.nextOutstandingBalanceMinor;
              settled += applied;
            }
            expect(balance).toBeGreaterThanOrEqual(0n);
            expect(balance + settled).toBe(initialTotal);
          }

          // Final settlement for exact remaining balance reaches exactly 0
          if (balance > 0n) {
            const finalRes = applySettlementToBalance(balance, balance);
            expect(finalRes).toEqual({ ok: true, value: { nextOutstandingBalanceMinor: 0n } });
            settled += balance;
            balance = 0n;
          }
          expect(balance).toBe(0n);
          expect(settled).toBe(initialTotal);
        },
      ),
    );
  });
});
