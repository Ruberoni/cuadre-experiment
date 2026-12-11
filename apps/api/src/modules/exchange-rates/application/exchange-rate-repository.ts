import type { Rate } from "@cuadre/shared-kernel";
import type { ExchangeRate } from "../domain/exchange-rate.ts";

export interface ExchangeRateRepository {
  listAll(): Promise<readonly ExchangeRate[]>;
  findById(id: string): Promise<ExchangeRate | null>;
  findByDate(effectiveDate: string): Promise<ExchangeRate | null>;
  findEffectiveForDate(date: string): Promise<ExchangeRate | null>;
  create(input: { effectiveDate: string; rate: Rate }): Promise<ExchangeRate>;
  updateRate(id: string, rate: Rate): Promise<ExchangeRate | null>;
  freezeEffectiveForDate(date: string): Promise<ExchangeRate | null>;
}
