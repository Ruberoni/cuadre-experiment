import { z } from "@hono/zod-openapi";

export const UNITS_OF_MEASURE = ["UNIT", "BOX", "BULK", "KILOGRAM", "LITER"] as const;

export const unitOfMeasureSchema = z.enum(UNITS_OF_MEASURE).openapi("UnitOfMeasure");

export type UnitOfMeasure = z.infer<typeof unitOfMeasureSchema>;

export function unitOfMeasureAllowsDecimals(uom: UnitOfMeasure): boolean {
  return uom === "KILOGRAM" || uom === "LITER";
}

export const IVA_RATES = ["GENERAL", "REDUCED", "EXEMPT"] as const;

export const IVA_RATE_PERCENT: Readonly<Record<(typeof IVA_RATES)[number], number>> = {
  GENERAL: 16,
  REDUCED: 8,
  EXEMPT: 0,
};

export const ivaRateSchema = z.enum(IVA_RATES).openapi("IvaRate");

export type IvaRate = z.infer<typeof ivaRateSchema>;

export const SKU_MAX_LENGTH = 20;
export const SKU_PATTERN = /^[A-Z0-9-]+$/;

export const productSchema = z
  .object({
    id: z.string().uuid(),
    sku: z.string().min(1).max(SKU_MAX_LENGTH),
    name: z.string().min(1).max(120),
    unitOfMeasure: unitOfMeasureSchema,
    salePriceMinor: z.number().int().positive(),
    salePriceCurrency: z.literal("USD"),
    ivaRate: ivaRateSchema,
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Product");

export type ProductDto = z.infer<typeof productSchema>;

export const createProductRequestSchema = z
  .object({
    sku: z.string().trim().min(1).max(SKU_MAX_LENGTH),
    name: z.string().trim().min(1).max(120),
    unitOfMeasure: unitOfMeasureSchema,
    salePriceMinor: z.number().int().positive(),
    ivaRate: ivaRateSchema,
  })
  .openapi("CreateProductRequest");

export type CreateProductRequest = z.infer<typeof createProductRequestSchema>;

export const updateProductRequestSchema = z
  .object({
    sku: z.string().trim().min(1).max(SKU_MAX_LENGTH).optional(),
    name: z.string().trim().min(1).max(120).optional(),
    unitOfMeasure: unitOfMeasureSchema.optional(),
    salePriceMinor: z.number().int().positive().optional(),
    ivaRate: ivaRateSchema.optional(),
  })
  .openapi("UpdateProductRequest");

export type UpdateProductRequest = z.infer<typeof updateProductRequestSchema>;

export const listProductsQuerySchema = z.object({
  search: z.string().trim().optional(),
});

export const listProductsResponseSchema = z
  .object({
    items: z.array(productSchema),
  })
  .openapi("ListProductsResponse");

export type ListProductsResponse = z.infer<typeof listProductsResponseSchema>;

export const productResponseSchema = z
  .object({
    item: productSchema,
  })
  .openapi("ProductResponse");

export type ProductResponse = z.infer<typeof productResponseSchema>;
