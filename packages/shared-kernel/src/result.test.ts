import { describe, expect, it } from "vitest";
import { err, invalid, isErr, isOk, ok } from "./result.ts";

describe("Result helpers", () => {
  it("constructs Ok and discriminates with isOk/isErr", () => {
    const result = ok(42);
    expect(result).toEqual({ ok: true, value: 42 });
    expect(isOk(result)).toBe(true);
    expect(isErr(result)).toBe(false);
  });

  it("constructs Err and discriminates with isOk/isErr", () => {
    const result = err("INSUFFICIENT_STOCK");
    expect(result).toEqual({ ok: false, error: "INSUFFICIENT_STOCK" });
    expect(isOk(result)).toBe(false);
    expect(isErr(result)).toBe(true);
  });

  it("constructs ValidationFailure with field issues (ADR-009 amendment)", () => {
    const failure = invalid([
      { field: "sku", code: "REQUIRED" },
      { field: "salePriceMinor", code: "MUST_BE_POSITIVE" },
    ]);
    expect(failure).toEqual({
      ok: false,
      error: "VALIDATION_ERROR",
      issues: [
        { field: "sku", code: "REQUIRED" },
        { field: "salePriceMinor", code: "MUST_BE_POSITIVE" },
      ],
    });
    expect(isOk(failure)).toBe(false);
  });
});
