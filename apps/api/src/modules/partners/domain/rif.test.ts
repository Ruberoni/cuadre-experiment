import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { computeRifCheckDigit, parseRif, RIF_PREFIXES } from "./rif.ts";

describe("Venezuelan RIF validation", () => {
  it("accepts known valid Venezuelan RIFs and normalizes formatting", () => {
    expect(parseRif("G-20000110-0")).toEqual({ ok: true, value: "G-20000110-0" }); // BCV
    expect(parseRif("g200003030")).toEqual({ ok: true, value: "G-20000303-0" }); // SENIAT
    expect(parseRif("J-00006372-9")).toEqual({ ok: true, value: "J-00006372-9" }); // Empresas Polar
    expect(parseRif(" j-00124134-5 ")).toEqual({ ok: true, value: "J-00124134-5" }); // CANTV
  });

  it("rejects malformed RIFs", () => {
    expect(parseRif("")).toEqual({ ok: false, error: "INVALID_RIF_FORMAT" });
    expect(parseRif("X-12345678-9")).toEqual({ ok: false, error: "INVALID_RIF_FORMAT" });
    expect(parseRif("J-1234567-9")).toEqual({ ok: false, error: "INVALID_RIF_FORMAT" });
    expect(parseRif("J-123456789-0")).toEqual({ ok: false, error: "INVALID_RIF_FORMAT" });
  });

  it("rejects wrong check digits", () => {
    expect(parseRif("J-00006372-0")).toEqual({ ok: false, error: "INVALID_RIF_CHECK_DIGIT" });
    expect(parseRif("G-20000110-1")).toEqual({ ok: false, error: "INVALID_RIF_CHECK_DIGIT" });
  });

  it("property: every generated prefix + 8 digits + computed check digit parses and is idempotent", () => {
    const prefixArb = fc.constantFrom(...RIF_PREFIXES);
    const bodyArb = fc.integer({ min: 0, max: 99_999_999 }).map((n) => String(n).padStart(8, "0"));

    fc.assert(
      fc.property(prefixArb, bodyArb, (prefix, body) => {
        const check = computeRifCheckDigit(prefix, body);
        expect(check).toBeGreaterThanOrEqual(0);
        expect(check).toBeLessThanOrEqual(9);

        const canonical = `${prefix}-${body}-${check}`;
        const parsed = parseRif(canonical);
        expect(parsed).toEqual({ ok: true, value: canonical });

        // Compact lowercase form normalizes identically
        const compact = `${prefix.toLowerCase()}${body}${check}`;
        expect(parseRif(compact)).toEqual({ ok: true, value: canonical });

        // Altering check digit always fails
        const wrongCheck = (check + 1) % 10;
        expect(parseRif(`${prefix}-${body}-${wrongCheck}`)).toEqual({
          ok: false,
          error: "INVALID_RIF_CHECK_DIGIT",
        });
      }),
    );
  });
});
