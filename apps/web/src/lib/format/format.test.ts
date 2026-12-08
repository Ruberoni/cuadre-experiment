import { CURRENCIES, type Currency, parseRate } from "@cuadre/shared-kernel";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
  formatDateEsVe,
  formatMinorEsVe,
  formatMoney,
  formatRateEsVe,
  parseMoneyInputEsVe,
} from "./index.ts";

const NUM_RUNS = process.env.CI ? 500 : 100;

describe("es-VE formatting and parsing", () => {
  it("formats USD and VES money using glossary symbols and es-VE separators", () => {
    expect(formatMoney({ amountMinor: 123456, currency: "USD" })).toBe("$ 1.234,56");
    expect(formatMoney({ amountMinor: 123456, currency: "VES" })).toBe("Bs. 1.234,56");
    expect(formatMoney({ amountMinor: -50, currency: "USD" })).toBe("-$ 0,50");
    expect(formatMoney({ amountMinor: 0, currency: "VES" })).toBe("Bs. 0,00");
  });

  it("parses es-VE money input strings into exact minor units", () => {
    expect(parseMoneyInputEsVe("1.234,56", "USD")).toEqual({
      ok: true,
      value: { amountMinor: 123456, currency: "USD" },
    });
    expect(parseMoneyInputEsVe("$ 12,5", "USD")).toEqual({
      ok: true,
      value: { amountMinor: 1250, currency: "USD" },
    });
    expect(parseMoneyInputEsVe("Bs. 100", "VES")).toEqual({
      ok: true,
      value: { amountMinor: 10000, currency: "VES" },
    });
    expect(parseMoneyInputEsVe("12.34", "USD")).toEqual({ ok: false, error: "INVALID_AMOUNT" });
    expect(parseMoneyInputEsVe("12,345", "USD")).toEqual({ ok: false, error: "INVALID_AMOUNT" });
    expect(parseMoneyInputEsVe("", "USD")).toEqual({ ok: false, error: "INVALID_AMOUNT" });
  });

  it("formats BCV rates with 8 decimals in es-VE", () => {
    const rate = parseRate("1236.54321");
    expect(rate.ok).toBe(true);
    if (rate.ok) {
      expect(formatRateEsVe(rate.value)).toBe("1.236,54321000");
    }
  });

  it("formats dates as dd/mm/aaaa without timezone drift", () => {
    expect(formatDateEsVe("2026-11-17")).toBe("17/11/2026");
    expect(formatDateEsVe("2026-01-05T00:00:00.000Z")).toBe("05/01/2026");
  });

  it("property: parseMoneyInputEsVe(formatMinorEsVe(n)) round-trips identically", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<Currency>(...CURRENCIES),
        fc.integer({ min: -100_000_000, max: 100_000_000 }),
        (currency, minor) => {
          const formatted = formatMinorEsVe(minor);
          const parsed = parseMoneyInputEsVe(formatted, currency);
          expect(parsed).toEqual({
            ok: true,
            value: { amountMinor: minor, currency },
          });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});
