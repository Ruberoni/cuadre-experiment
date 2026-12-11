import { addDaysToIsoDate, formatRateCanonical } from "@cuadre/shared-kernel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  MAX_DAYS_AHEAD,
  validateRecordExchangeRate,
  validateUpdateExchangeRate,
} from "./exchange-rate.ts";

describe("exchange-rate domain validation (ADR-005)", () => {
  const today = "2026-06-10";

  it("accepts past, today, and up to 7 days ahead", () => {
    for (const offset of [-30, -1, 0, 1, 7]) {
      const effectiveDate = addDaysToIsoDate(today, offset);
      const res = validateRecordExchangeRate({ effectiveDate, rate: "36.50123456" }, today);
      expect(res.ok).toBe(true);
      if (res.ok) {
        expect(res.value.effectiveDate).toBe(effectiveDate);
        expect(formatRateCanonical(res.value.rate)).toBe("36.50123456");
      }
    }
  });

  it("rejects dates more than 7 days ahead", () => {
    const tooFar = addDaysToIsoDate(today, MAX_DAYS_AHEAD + 1);
    const res = validateRecordExchangeRate({ effectiveDate: tooFar, rate: "36.5" }, today);
    expect(res.ok).toBe(false);
    if (!res.ok) {
      expect(res.error).toBe("VALIDATION_ERROR");
      expect(res.issues).toContainEqual({
        field: "effectiveDate",
        code: "RATE_DATE_TOO_FAR_IN_FUTURE",
      });
    }
  });

  it("rejects impossible calendar dates and non-positive or >8-decimal rates", () => {
    const badDate = validateRecordExchangeRate(
      { effectiveDate: "2026-02-30", rate: "36.5" },
      today,
    );
    expect(badDate.ok).toBe(false);

    const zeroRate = validateUpdateExchangeRate("0");
    expect(zeroRate.ok).toBe(false);

    const nineDecimals = validateUpdateExchangeRate("36.123456789");
    expect(nineDecimals.ok).toBe(false);
  });

  it("property: any offset in [-365, 7] with positive 8-decimal rate validates cleanly", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -365, max: 7 }),
        fc.bigInt({ min: 1n, max: 999_999_999_999n }),
        (offset, scaled) => {
          const intPart = scaled / 100_000_000n;
          const fracPart = (scaled % 100_000_000n).toString().padStart(8, "0");
          const rawRate = `${intPart}.${fracPart}`;
          const effectiveDate = addDaysToIsoDate(today, offset);
          const res = validateRecordExchangeRate({ effectiveDate, rate: rawRate }, today);
          expect(res.ok).toBe(true);
          if (res.ok) {
            expect(res.value.rate.scaled).toBe(scaled);
          }
        },
      ),
    );
  });

  it("property: any offset > 7 is rejected with RATE_DATE_TOO_FAR_IN_FUTURE", () => {
    fc.assert(
      fc.property(fc.integer({ min: 8, max: 365 }), (offset) => {
        const effectiveDate = addDaysToIsoDate(today, offset);
        const res = validateRecordExchangeRate({ effectiveDate, rate: "40.00000000" }, today);
        expect(res.ok).toBe(false);
      }),
    );
  });
});
