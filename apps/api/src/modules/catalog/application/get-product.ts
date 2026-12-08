import { err, ok, type Result } from "@cuadre/shared-kernel";
import type { Product } from "../domain/product.ts";
import type { ProductRepository } from "./product-repository.ts";

export async function getProduct(
  repo: ProductRepository,
  id: string,
): Promise<Result<Product, "PRODUCT_NOT_FOUND">> {
  const product = await repo.findById(id);
  if (!product) {
    return err("PRODUCT_NOT_FOUND");
  }
  return ok(product);
}
