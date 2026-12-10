import { describe, expect, it } from "vitest";
import {
  computeLineSubtotalMinor,
  formatQuantityCanonical,
  parseQuantityMilli,
  validateQuantityMilli,
} from "./quantity.ts";

describe("quantity utilities", () => {
  it("enforces whole numbers when decimals are not allowed", () => {
    expect(parseQuantityMilli("5", false)).toEqual({ ok: true, value: 5000n });
    expect(parseQuantityMilli("5.000", false)).toEqual({ ok: true, value: 5000n });
    expect(parseQuantityMilli("5.5", false)).toEqual({ ok: false, error: "DECIMALS_NOT_ALLOWED" });
    expect(validateQuantityMilli(1500n, false)).toEqual({
      ok: false,
      error: "DECIMALS_NOT_ALLOWED",
    });
  });

  it("allows up to 3 decimals when decimals are allowed", () => {
    expect(parseQuantityMilli("2.375", true)).toEqual({ ok: true, value: 2375n });
    expect(parseQuantityMilli("0.001", true)).toEqual({ ok: true, value: 1n });
    expect(parseQuantityMilli("2.3755", true)).toEqual({ ok: false, error: "INVALID_QUANTITY" });
    expect(parseQuantityMilli("0", true)).toEqual({ ok: false, error: "NON_POSITIVE_QUANTITY" });
    expect(parseQuantityMilli("0", true, { allowZero: true })).toEqual({ ok: true, value: 0n });
  });

  it("formats quantities cleanly", () => {
    expect(formatQuantityCanonical(5000n, false)).toBe("5");
    expect(formatQuantityCanonical(2375n, true)).toBe("2.375");
    expect(formatQuantityCanonical(2500n, true)).toBe("2.5");
    expect(formatQuantityCanonical(2000n, true)).toBe("2");
  });

  it("computes line subtotals rounding half away from zero", () => {
    // 1.500 kg * $1.01 (101 minor) = 151.5 -> 152 minor
    expect(computeLineSubtotalMinor(101n, 1500n)).toBe(152n);
    // 10 units * $5.00 (500 minor) = 5000 minor
    expect(computeLineSubtotalMinor(500n, 10000n)).toBe(5000n);
  });
});
