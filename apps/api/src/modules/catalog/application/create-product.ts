import { err, ok, type Result } from "@cuadre/shared-kernel";
import {
  type Product,
  type ProductInput,
  type ProductValidationFailure,
  validateProductInput,
} from "../domain/product.ts";
import type { ProductRepository } from "./product-repository.ts";

export async function createProduct(
  repo: ProductRepository,
  input: ProductInput,
): Promise<Result<Product, "DUPLICATE_SKU"> | ProductValidationFailure> {
  const validated = validateProductInput(input);
  if (!validated.ok) {
    return validated;
  }

  const existing = await repo.findBySku(validated.value.sku);
  if (existing) {
    return err("DUPLICATE_SKU");
  }

  const created = await repo.create(validated.value);
  return ok(created);
}
