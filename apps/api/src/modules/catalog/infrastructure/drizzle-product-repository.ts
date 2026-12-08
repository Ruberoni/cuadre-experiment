import type { IvaRate, UnitOfMeasure } from "@cuadre/contracts";
import { asc, eq, ilike, or } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { ProductRepository } from "../application/product-repository.ts";
import type { Product, ValidatedProductData } from "../domain/product.ts";
import { type ProductRow, productsTable } from "./catalog.table.ts";

function toDomain(row: ProductRow): Product {
  return {
    id: row.id,
    sku: row.sku,
    name: row.name,
    unitOfMeasure: row.unitOfMeasure as UnitOfMeasure,
    salePrice: {
      amountMinor: row.salePriceMinor,
      currency: "USD",
    },
    ivaRate: row.ivaRate as IvaRate,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createDrizzleProductRepository(db: DbExecutor): ProductRepository {
  return {
    async list(search?: string): Promise<readonly Product[]> {
      const trimmed = search?.trim();
      const rows = trimmed
        ? await db
            .select()
            .from(productsTable)
            .where(
              or(
                ilike(productsTable.sku, `%${trimmed}%`),
                ilike(productsTable.name, `%${trimmed}%`),
              ),
            )
            .orderBy(asc(productsTable.sku))
        : await db.select().from(productsTable).orderBy(asc(productsTable.sku));

      return rows.map(toDomain);
    },

    async findById(id: string): Promise<Product | null> {
      const rows = await db.select().from(productsTable).where(eq(productsTable.id, id)).limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async findBySku(sku: string): Promise<Product | null> {
      const rows = await db.select().from(productsTable).where(eq(productsTable.sku, sku)).limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async create(data: ValidatedProductData): Promise<Product> {
      const rows = await db
        .insert(productsTable)
        .values({
          sku: data.sku,
          name: data.name,
          unitOfMeasure: data.unitOfMeasure,
          salePriceMinor: data.salePrice.amountMinor,
          ivaRate: data.ivaRate,
        })
        .returning();

      const created = rows[0];
      if (!created) {
        throw new Error("Failed to insert product");
      }
      return toDomain(created);
    },

    async update(id: string, data: ValidatedProductData): Promise<Product | null> {
      const rows = await db
        .update(productsTable)
        .set({
          sku: data.sku,
          name: data.name,
          unitOfMeasure: data.unitOfMeasure,
          salePriceMinor: data.salePrice.amountMinor,
          ivaRate: data.ivaRate,
          updatedAt: new Date(),
        })
        .where(eq(productsTable.id, id))
        .returning();

      const updated = rows[0];
      return updated ? toDomain(updated) : null;
    },
  };
}
