import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  convertMoney,
  convertUsdToVes,
  convertVesToUsd,
  createRateFromScaled,
  formatRateCanonical,
  parseRate,
  RATE_SCALE,
} from "./rate.ts";

const NUM_RUNS = process.env.CI ? 500 : 100;

// Realistic BCV rates: 0.00000001 up to 10000.00000000
const rateScaledArb = fc.bigInt({ min: 1n, max: 1_000_000_000_000n });
const positiveRateScaledArb = fc.bigInt({ min: 100_000_000n, max: 1_000_000_000_000n }); // >= 1.00000000

describe("Rate value object (ADR-005)", () => {
  it("parses and formats exact 8-decimal rates", () => {
    const parsed = parseRate("36.54321");
    expect(parsed).toEqual({ ok: true, value: { scaled: 3_654_321_000n } });
    if (parsed.ok) {
      expect(formatRateCanonical(parsed.value)).toBe("36.54321000");
    }

    const full8 = parseRate("45.12345678");
    expect(full8).toEqual({ ok: true, value: { scaled: 4_512_345_678n } });
    if (full8.ok) {
      expect(formatRateCanonical(full8.value)).toBe("45.12345678");
    }
  });

  it("rejects zero, negative, or >8 decimal rates", () => {
    expect(parseRate("0")).toEqual({ ok: false, error: "NON_POSITIVE_RATE" });
    expect(parseRate("0.00000000")).toEqual({ ok: false, error: "NON_POSITIVE_RATE" });
    expect(parseRate("-36.5")).toEqual({ ok: false, error: "INVALID_RATE" });
    expect(parseRate("36.123456789")).toEqual({ ok: false, error: "INVALID_RATE" });
    expect(parseRate("36,5")).toEqual({ ok: false, error: "INVALID_RATE" });
    expect(createRateFromScaled(0n)).toEqual({ ok: false, error: "NON_POSITIVE_RATE" });
    expect(createRateFromScaled(-1n)).toEqual({ ok: false, error: "NON_POSITIVE_RATE" });
  });

  it("converts USD <-> VES with half-away-from-zero rounding", () => {
    const rateRes = parseRate("36.50000000");
    expect(rateRes.ok).toBe(true);
    if (!rateRes.ok) return;

    // $10.00 * 36.5 = Bs. 365.00
    expect(convertUsdToVes({ amountMinor: 1000, currency: "USD" }, rateRes.value)).toEqual({
      ok: true,
      value: { amountMinor: 36500, currency: "VES" },
    });

    // $0.01 * 36.5 = Bs. 0.365 -> Bs. 0.37 (half away from zero)
    expect(convertUsdToVes({ amountMinor: 1, currency: "USD" }, rateRes.value)).toEqual({
      ok: true,
      value: { amountMinor: 37, currency: "VES" },
    });

    // Bs. 365.00 / 36.5 = $10.00
    expect(convertVesToUsd({ amountMinor: 36500, currency: "VES" }, rateRes.value)).toEqual({
      ok: true,
      value: { amountMinor: 1000, currency: "USD" },
    });

    // Same-currency convertMoney is identity
    const usd = { amountMinor: 1234, currency: "USD" as const };
    expect(convertMoney(usd, "USD", rateRes.value)).toEqual({ ok: true, value: usd });
  });

  it("rejects mismatched currency on directed conversions", () => {
    const rate = { scaled: 3_650_000_000n };
    expect(convertUsdToVes({ amountMinor: 100, currency: "VES" }, rate)).toEqual({
      ok: false,
      error: "CURRENCY_MISMATCH",
    });
    expect(convertVesToUsd({ amountMinor: 100, currency: "USD" }, rate)).toEqual({
      ok: false,
      error: "CURRENCY_MISMATCH",
    });
  });

  it("property: parseRate(formatRateCanonical(r)) round-trips identically", () => {
    fc.assert(
      fc.property(rateScaledArb, (scaled) => {
        const rate = { scaled };
        const formatted = formatRateCanonical(rate);
        const reparsed = parseRate(formatted);
        expect(reparsed).toEqual({ ok: true, value: rate });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("property: USD -> VES -> USD round-trip error is at most 1 minor unit when rate >= 1", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -10_000_000, max: 10_000_000 }),
        positiveRateScaledArb,
        (usdMinor, scaled) => {
          const rate = { scaled };
          const usd = { amountMinor: usdMinor, currency: "USD" as const };
          const ves = convertUsdToVes(usd, rate);
          expect(ves.ok).toBe(true);
          if (!ves.ok) return;
          const backToUsd = convertVesToUsd(ves.value, rate);
          expect(backToUsd.ok).toBe(true);
          if (!backToUsd.ok) return;
          expect(Math.abs(backToUsd.value.amountMinor - usdMinor)).toBeLessThanOrEqual(1);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it("property: USD -> VES conversion preserves sign and monotonicity", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.bigInt({ min: RATE_SCALE, max: 50_000n * RATE_SCALE }),
        (a, b, scaled) => {
          const rate = { scaled };
          const va = convertUsdToVes({ amountMinor: a, currency: "USD" }, rate);
          const vb = convertUsdToVes({ amountMinor: b, currency: "USD" }, rate);
          expect(va.ok && vb.ok).toBe(true);
          if (!va.ok || !vb.ok) return;
          if (a <= b) {
            expect(va.value.amountMinor).toBeLessThanOrEqual(vb.value.amountMinor);
          } else {
            expect(va.value.amountMinor).toBeGreaterThanOrEqual(vb.value.amountMinor);
          }
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
