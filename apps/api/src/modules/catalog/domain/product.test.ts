import { describe, expect, it } from "vitest";
import { normalizeSku, validateProductInput } from "./product.ts";

describe("catalog domain: Product", () => {
  it("normalizes SKU by trimming and uppercasing", () => {
    expect(normalizeSku("  har-001  ")).toBe("HAR-001");
  });

  it("validates a correct product input", () => {
    const result = validateProductInput({
      sku: "har-001",
      name: "  Harina de Maíz Precocida 1kg  ",
      unitOfMeasure: "UNIT",
      salePriceMinor: 150,
      ivaRate: "EXEMPT",
    });

    expect(result).toEqual({
      ok: true,
      value: {
        sku: "HAR-001",
        name: "Harina de Maíz Precocida 1kg",
        unitOfMeasure: "UNIT",
        salePrice: { amountMinor: 150, currency: "USD" },
        ivaRate: "EXEMPT",
      },
    });
  });

  it("returns structured validation issues when multiple fields are invalid", () => {
    const result = validateProductInput({
      sku: "bad sku!",
      name: "   ",
      unitOfMeasure: "INVALID",
      salePriceMinor: 0,
      ivaRate: "OTHER",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toBe("VALIDATION_ERROR");
      expect(result.issues).toEqual([
        { field: "sku", code: "INVALID_FORMAT" },
        { field: "name", code: "REQUIRED" },
        { field: "unitOfMeasure", code: "INVALID_OPTION" },
        { field: "ivaRate", code: "INVALID_OPTION" },
        { field: "salePriceMinor", code: "MUST_BE_POSITIVE_INTEGER" },
      ]);
    }
  });

  it("rejects SKU longer than 20 characters and float prices", () => {
    const result = validateProductInput({
      sku: "A".repeat(21),
      name: "Producto válido",
      unitOfMeasure: "BOX",
      salePriceMinor: 12.5,
      ivaRate: "GENERAL",
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues).toEqual([
        { field: "sku", code: "TOO_LONG" },
        { field: "salePriceMinor", code: "MUST_BE_POSITIVE_INTEGER" },
      ]);
    }
  });
});
