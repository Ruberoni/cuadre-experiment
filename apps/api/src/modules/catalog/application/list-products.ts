import { ok, type Result } from "@cuadre/shared-kernel";
import type { Product } from "../domain/product.ts";
import type { ProductRepository } from "./product-repository.ts";

export async function listProducts(
  repo: ProductRepository,
  search?: string,
): Promise<Result<readonly Product[], never>> {
  const products = await repo.list(search);
  return ok(products);
}
