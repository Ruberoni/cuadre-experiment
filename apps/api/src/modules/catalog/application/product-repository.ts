import type { Product, ValidatedProductData } from "../domain/product.ts";

export type ProductRepository = {
  list(search?: string): Promise<readonly Product[]>;
  findById(id: string): Promise<Product | null>;
  findBySku(sku: string): Promise<Product | null>;
  create(data: ValidatedProductData): Promise<Product>;
  update(id: string, data: ValidatedProductData): Promise<Product | null>;
};
