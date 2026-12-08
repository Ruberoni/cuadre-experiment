import type { DbExecutor } from "../../db/client.ts";
import { createProduct } from "./application/create-product.ts";
import { getProduct } from "./application/get-product.ts";
import { listProducts } from "./application/list-products.ts";
import type { Product, ProductInput } from "./domain/product.ts";
import { createCatalogRoutes } from "./http/catalog.routes.ts";
import { createDrizzleProductRepository } from "./infrastructure/drizzle-product-repository.ts";

export { createCatalogRoutes, type Product, type ProductInput };

export function getProductById(db: DbExecutor, id: string) {
  return getProduct(createDrizzleProductRepository(db), id);
}

export function listAllProducts(db: DbExecutor, search?: string) {
  return listProducts(createDrizzleProductRepository(db), search);
}

export function createCatalogProduct(db: DbExecutor, input: ProductInput) {
  return createProduct(createDrizzleProductRepository(db), input);
}
