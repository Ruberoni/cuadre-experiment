import type { DbExecutor } from "../../db/client.ts";
import {
  freezeEffectiveExchangeRate,
  lookupEffectiveExchangeRate,
  recordExchangeRate,
} from "./application/use-cases.ts";
import type { ExchangeRate, RecordExchangeRateInput } from "./domain/exchange-rate.ts";
import { createExchangeRatesRoutes } from "./http/exchange-rates.routes.ts";
import { createDrizzleExchangeRateRepository } from "./infrastructure/drizzle-exchange-rate-repository.ts";

export { createExchangeRatesRoutes, type ExchangeRate, type RecordExchangeRateInput };

export function getEffectiveExchangeRate(db: DbExecutor, date: string) {
  return lookupEffectiveExchangeRate(createDrizzleExchangeRateRepository(db), date);
}

export function freezeExchangeRateForDate(db: DbExecutor, date: string) {
  return freezeEffectiveExchangeRate(createDrizzleExchangeRateRepository(db), date);
}

export function recordBcvExchangeRate(
  db: DbExecutor,
  input: RecordExchangeRateInput,
  today?: string,
) {
  return recordExchangeRate(createDrizzleExchangeRateRepository(db), input, today);
}
