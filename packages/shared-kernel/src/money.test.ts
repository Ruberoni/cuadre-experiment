import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { CURRENCIES, type Currency } from "./currency.ts";
import {
  addMoney,
  compareMoney,
  createMoney,
  formatMoneyCanonical,
  moneyEquals,
  moneyFromDecimalString,
  multiplyMoneyByRatio,
  negateMoney,
  percentageOfMoney,
  subtractMoney,
  sumMoney,
  zeroMoney,
} from "./money.ts";
import { divRoundHalfAwayFromZero } from "./rounding.ts";

const NUM_RUNS = process.env.CI ? 500 : 100;

const currencyArb = fc.constantFrom<Currency>(...CURRENCIES);
const safeMinorArb = fc.integer({ min: -1_000_000_000, max: 1_000_000_000 });

describe("divRoundHalfAwayFromZero (ADR-005)", () => {
  it("rounds exact halves away from zero for positive and negative numbers", () => {
    expect(divRoundHalfAwayFromZero(1n, 2n)).toBe(1n);
    expect(divRoundHalfAwayFromZero(3n, 2n)).toBe(2n);
    expect(divRoundHalfAwayFromZero(5n, 2n)).toBe(3n);
    expect(divRoundHalfAwayFromZero(-1n, 2n)).toBe(-1n);
    expect(divRoundHalfAwayFromZero(-3n, 2n)).toBe(-2n);
    expect(divRoundHalfAwayFromZero(-5n, 2n)).toBe(-3n);
    expect(divRoundHalfAwayFromZero(0n, 2n)).toBe(0n);
    expect(divRoundHalfAwayFromZero(2n, 5n)).toBe(0n);
    expect(divRoundHalfAwayFromZero(3n, 5n)).toBe(1n);
    expect(divRoundHalfAwayFromZero(-2n, 5n)).toBe(0n);
    expect(divRoundHalfAwayFromZero(-3n, 5n)).toBe(-1n);
  });

  it("property: odd symmetry round(-n / d) === -round(n / d)", () => {
    fc.assert(
      fc.property(
        fc.bigInt({ min: -10_000_000n, max: 10_000_000n }),
        fc.bigInt({ min: 1n, max: 1_000_000n }),
        (num, den) => {
          expect(divRoundHalfAwayFromZero(-num, den)).toBe(-divRoundHalfAwayFromZero(num, den));
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

describe("Money value object (ADR-005)", () => {
  it("rejects non-integer minor units", () => {
    expect(createMoney(12.34, "USD")).toEqual({ ok: false, error: "INVALID_MINOR_AMOUNT" });
    expect(createMoney(Number.NaN, "USD")).toEqual({ ok: false, error: "INVALID_MINOR_AMOUNT" });
    expect(createMoney(Number.POSITIVE_INFINITY, "VES")).toEqual({
      ok: false,
      error: "INVALID_MINOR_AMOUNT",
    });
  });

  it("parses canonical decimal strings with half-away-from-zero rounding", () => {
    expect(moneyFromDecimalString("12.345", "USD")).toEqual({
      ok: true,
      value: { amountMinor: 1235, currency: "USD" },
    });
    expect(moneyFromDecimalString("-12.345", "USD")).toEqual({
      ok: true,
      value: { amountMinor: -1235, currency: "USD" },
    });
    expect(moneyFromDecimalString("100", "VES")).toEqual({
      ok: true,
      value: { amountMinor: 10000, currency: "VES" },
    });
    expect(moneyFromDecimalString("0.005", "USD")).toEqual({
      ok: true,
      value: { amountMinor: 1, currency: "USD" },
    });
    expect(moneyFromDecimalString("abc", "USD")).toEqual({
      ok: false,
      error: "INVALID_MONEY_STRING",
    });
  });

  it("rejects cross-currency arithmetic", () => {
    const usd = { amountMinor: 1000, currency: "USD" as const };
    const ves = { amountMinor: 1000, currency: "VES" as const };
    expect(addMoney(usd, ves)).toEqual({ ok: false, error: "CURRENCY_MISMATCH" });
    expect(subtractMoney(usd, ves)).toEqual({ ok: false, error: "CURRENCY_MISMATCH" });
    expect(compareMoney(usd, ves)).toEqual({ ok: false, error: "CURRENCY_MISMATCH" });
    expect(sumMoney([usd, ves], "USD")).toEqual({ ok: false, error: "CURRENCY_MISMATCH" });
  });

  it("computes percentages with half-away-from-zero rounding (IVA 16%, 8%, IGTF 3%)", () => {
    // 100.00 * 16% = 16.00
    expect(percentageOfMoney({ amountMinor: 10000, currency: "USD" }, 16)).toEqual({
      ok: true,
      value: { amountMinor: 1600, currency: "USD" },
    });
    // 0.03 * 16% = 0.0048 -> 0.00; 0.04 * 16% = 0.0064 -> 0.01
    expect(percentageOfMoney({ amountMinor: 3, currency: "USD" }, 16)).toEqual({
      ok: true,
      value: { amountMinor: 0, currency: "USD" },
    });
    expect(percentageOfMoney({ amountMinor: 4, currency: "USD" }, 16)).toEqual({
      ok: true,
      value: { amountMinor: 1, currency: "USD" },
    });
    // Exact half: 0.25 * 50% = 0.125 -> 0.13 (half away from zero)
    expect(percentageOfMoney({ amountMinor: 25, currency: "USD" }, 50)).toEqual({
      ok: true,
      value: { amountMinor: 13, currency: "USD" },
    });
  });

  it("property: additive identity, commutativity, associativity, and inverse", () => {
    fc.assert(
      fc.property(currencyArb, safeMinorArb, safeMinorArb, safeMinorArb, (currency, a, b, c) => {
        const ma = { amountMinor: a, currency };
        const mb = { amountMinor: b, currency };
        const mc = { amountMinor: c, currency };
        const zero = zeroMoney(currency);

        // Identity
        const addZero = addMoney(ma, zero);
        expect(addZero.ok && moneyEquals(addZero.value, ma)).toBe(true);

        // Commutativity
        const ab = addMoney(ma, mb);
        const ba = addMoney(mb, ma);
        expect(ab.ok && ba.ok && moneyEquals(ab.value, ba.value)).toBe(true);

        // Associativity
        const abPlusC = ab.ok ? addMoney(ab.value, mc) : ab;
        const bc = addMoney(mb, mc);
        const aPlusBc = bc.ok ? addMoney(ma, bc.value) : bc;
        expect(abPlusC.ok && aPlusBc.ok && moneyEquals(abPlusC.value, aPlusBc.value)).toBe(true);

        // Inverse
        const negA = negateMoney(ma);
        const sumInv = negA.ok ? addMoney(ma, negA.value) : negA;
        expect(sumInv.ok && moneyEquals(sumInv.value, zero)).toBe(true);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("property: canonical string format and parse round-trip is exact", () => {
    fc.assert(
      fc.property(currencyArb, safeMinorArb, (currency, minor) => {
        const original = { amountMinor: minor, currency };
        const canonical = formatMoneyCanonical(original);
        const parsed = moneyFromDecimalString(canonical, currency);
        expect(parsed).toEqual({ ok: true, value: original });
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it("property: multiplyMoneyByRatio by n/n preserves exact amount", () => {
    fc.assert(
      fc.property(
        currencyArb,
        safeMinorArb,
        fc.bigInt({ min: 1n, max: 100_000n }),
        (currency, minor, factor) => {
          const original = { amountMinor: minor, currency };
          const result = multiplyMoneyByRatio(original, factor, factor);
          expect(result).toEqual({ ok: true, value: original });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
