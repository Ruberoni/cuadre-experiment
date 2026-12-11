import { and, asc, eq, ilike, or, type SQL } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { PartnerRepository } from "../application/partner-repository.ts";
import type { Partner } from "../domain/partner.ts";
import { type PartnerRow, partnersTable } from "./partners.table.ts";

function toDomain(row: PartnerRow): Partner {
  return {
    id: row.id,
    rif: row.rif,
    legalName: row.legalName,
    isSupplier: row.isSupplier,
    isCustomer: row.isCustomer,
    address: row.address,
    phone: row.phone,
    email: row.email,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createDrizzlePartnerRepository(db: DbExecutor): PartnerRepository {
  return {
    async list(filters) {
      const conditions: SQL[] = [];

      if (filters?.type === "supplier") {
        conditions.push(eq(partnersTable.isSupplier, true));
      } else if (filters?.type === "customer") {
        conditions.push(eq(partnersTable.isCustomer, true));
      }

      const trimmedSearch = filters?.search?.trim();
      if (trimmedSearch && trimmedSearch.length > 0) {
        const pattern = `%${trimmedSearch}%`;
        const searchCond = or(
          ilike(partnersTable.rif, pattern),
          ilike(partnersTable.legalName, pattern),
        );
        if (searchCond) {
          conditions.push(searchCond);
        }
      }

      const query = db.select().from(partnersTable);
      const rows =
        conditions.length > 0
          ? await query.where(and(...conditions)).orderBy(asc(partnersTable.legalName))
          : await query.orderBy(asc(partnersTable.legalName));

      return rows.map(toDomain);
    },

    async findById(id) {
      const rows = await db.select().from(partnersTable).where(eq(partnersTable.id, id)).limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async findByRif(rif) {
      const rows = await db.select().from(partnersTable).where(eq(partnersTable.rif, rif)).limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async create(input) {
      const rows = await db
        .insert(partnersTable)
        .values({
          rif: input.rif,
          legalName: input.legalName,
          isSupplier: input.isSupplier,
          isCustomer: input.isCustomer,
          address: input.address,
          phone: input.phone,
          email: input.email,
        })
        .returning();
      const created = rows[0];
      if (!created) {
        throw new Error("Failed to insert partner");
      }
      return toDomain(created);
    },

    async update(id, input) {
      const rows = await db
        .update(partnersTable)
        .set({
          rif: input.rif,
          legalName: input.legalName,
          isSupplier: input.isSupplier,
          isCustomer: input.isCustomer,
          address: input.address,
          phone: input.phone,
          email: input.email,
          updatedAt: new Date(),
        })
        .where(eq(partnersTable.id, id))
        .returning();
      const updated = rows[0];
      return updated ? toDomain(updated) : null;
    },
  };
}
