import { describe, expect, it } from "vitest";
import { createProductRequestSchema, IVA_RATE_PERCENT, UNITS_OF_MEASURE } from "./catalog.ts";

describe("catalog contracts", () => {
  it("accepts valid product creation payload", () => {
    const parsed = createProductRequestSchema.safeParse({
      sku: "HAR-001",
      name: "Harina de Maíz Precocida 1kg",
      unitOfMeasure: "UNIT",
      salePriceMinor: 150,
      ivaRate: "EXEMPT",
    });
    expect(parsed.success).toBe(true);
  });

  it("rejects non-positive or non-integer salePriceMinor", () => {
    expect(
      createProductRequestSchema.safeParse({
        sku: "HAR-001",
        name: "Harina",
        unitOfMeasure: "UNIT",
        salePriceMinor: 0,
        ivaRate: "GENERAL",
      }).success,
    ).toBe(false);

    expect(
      createProductRequestSchema.safeParse({
        sku: "HAR-001",
        name: "Harina",
        unitOfMeasure: "UNIT",
        salePriceMinor: 12.5,
        ivaRate: "GENERAL",
      }).success,
    ).toBe(false);
  });

  it("exposes exact glossary units and IVA percentages", () => {
    expect(UNITS_OF_MEASURE).toEqual(["UNIT", "BOX", "BULK", "KILOGRAM", "LITER"]);
    expect(IVA_RATE_PERCENT).toEqual({ GENERAL: 16, REDUCED: 8, EXEMPT: 0 });
  });
});
