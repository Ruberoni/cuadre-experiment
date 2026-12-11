import { createRateFromScaled, type Rate } from "@cuadre/shared-kernel";
import { and, desc, eq, lte } from "drizzle-orm";
import type { DbExecutor } from "../../../db/client.ts";
import type { ExchangeRateRepository } from "../application/exchange-rate-repository.ts";
import type { ExchangeRate } from "../domain/exchange-rate.ts";
import { type ExchangeRateRow, exchangeRatesTable } from "./exchange-rates.table.ts";

function toDomain(row: ExchangeRateRow): ExchangeRate {
  const parsed = createRateFromScaled(row.rateScaled);
  if (!parsed.ok) {
    throw new Error(`Corrupt exchange rate in DB for ${row.id}`);
  }
  return {
    id: row.id,
    effectiveDate: row.effectiveDate,
    rate: parsed.value,
    frozen: row.frozen,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function createDrizzleExchangeRateRepository(db: DbExecutor): ExchangeRateRepository {
  return {
    async listAll() {
      const rows = await db
        .select()
        .from(exchangeRatesTable)
        .orderBy(desc(exchangeRatesTable.effectiveDate));
      return rows.map(toDomain);
    },

    async findById(id) {
      const rows = await db
        .select()
        .from(exchangeRatesTable)
        .where(eq(exchangeRatesTable.id, id))
        .limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async findByDate(effectiveDate) {
      const rows = await db
        .select()
        .from(exchangeRatesTable)
        .where(eq(exchangeRatesTable.effectiveDate, effectiveDate))
        .limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async findEffectiveForDate(date) {
      const rows = await db
        .select()
        .from(exchangeRatesTable)
        .where(lte(exchangeRatesTable.effectiveDate, date))
        .orderBy(desc(exchangeRatesTable.effectiveDate))
        .limit(1);
      const row = rows[0];
      return row ? toDomain(row) : null;
    },

    async create(input) {
      const rows = await db
        .insert(exchangeRatesTable)
        .values({
          effectiveDate: input.effectiveDate,
          rateScaled: input.rate.scaled,
          frozen: false,
        })
        .returning();
      const created = rows[0];
      if (!created) {
        throw new Error("Failed to insert exchange rate");
      }
      return toDomain(created);
    },

    async updateRate(id: string, rate: Rate) {
      // Guard with frozen = false atomically in SQL so concurrent freeze wins safely
      const rows = await db
        .update(exchangeRatesTable)
        .set({
          rateScaled: rate.scaled,
          updatedAt: new Date(),
        })
        .where(and(eq(exchangeRatesTable.id, id), eq(exchangeRatesTable.frozen, false)))
        .returning();
      const updated = rows[0];
      return updated ? toDomain(updated) : null;
    },

    async freezeEffectiveForDate(date) {
      const rows = await db
        .select()
        .from(exchangeRatesTable)
        .where(lte(exchangeRatesTable.effectiveDate, date))
        .orderBy(desc(exchangeRatesTable.effectiveDate))
        .limit(1)
        .for("update");
      const target = rows[0];
      if (!target) {
        return null;
      }
      if (target.frozen) {
        return toDomain(target);
      }
      const updatedRows = await db
        .update(exchangeRatesTable)
        .set({
          frozen: true,
          updatedAt: new Date(),
        })
        .where(eq(exchangeRatesTable.id, target.id))
        .returning();
      const frozen = updatedRows[0];
      return frozen ? toDomain(frozen) : toDomain(target);
    },
  };
}
