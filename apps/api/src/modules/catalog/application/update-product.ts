import { err, ok, type Result } from "@cuadre/shared-kernel";
import {
  type Product,
  type ProductValidationFailure,
  validateProductInput,
} from "../domain/product.ts";
import type { ProductRepository } from "./product-repository.ts";

export type UpdateProductInput = {
  readonly sku?: string | undefined;
  readonly name?: string | undefined;
  readonly unitOfMeasure?: string | undefined;
  readonly salePriceMinor?: number | undefined;
  readonly ivaRate?: string | undefined;
};

export async function updateProduct(
  repo: ProductRepository,
  id: string,
  input: UpdateProductInput,
): Promise<Result<Product, "PRODUCT_NOT_FOUND" | "DUPLICATE_SKU"> | ProductValidationFailure> {
  const existing = await repo.findById(id);
  if (!existing) {
    return err("PRODUCT_NOT_FOUND");
  }

  const merged = validateProductInput({
    sku: input.sku ?? existing.sku,
    name: input.name ?? existing.name,
    unitOfMeasure: input.unitOfMeasure ?? existing.unitOfMeasure,
    salePriceMinor: input.salePriceMinor ?? existing.salePrice.amountMinor,
    ivaRate: input.ivaRate ?? existing.ivaRate,
  });

  if (!merged.ok) {
    return merged;
  }

  if (merged.value.sku !== existing.sku) {
    const conflict = await repo.findBySku(merged.value.sku);
    if (conflict && conflict.id !== existing.id) {
      return err("DUPLICATE_SKU");
    }
  }

  const updated = await repo.update(id, merged.value);
  if (!updated) {
    return err("PRODUCT_NOT_FOUND");
  }

  return ok(updated);
}
