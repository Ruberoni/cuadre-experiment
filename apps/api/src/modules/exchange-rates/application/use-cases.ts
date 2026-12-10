import {
  err,
  isValidIsoDate,
  ok,
  type Result,
  todayVenezuelaIsoDate,
  type ValidationFailure,
} from "@cuadre/shared-kernel";
import {
  type ExchangeRate,
  type ExchangeRateField,
  type ExchangeRateIssueCode,
  type RecordExchangeRateInput,
  validateRecordExchangeRate,
  validateUpdateExchangeRate,
} from "../domain/exchange-rate.ts";
import type { ExchangeRateRepository } from "./exchange-rate-repository.ts";

export async function listExchangeRates(
  repo: ExchangeRateRepository,
): Promise<Result<readonly ExchangeRate[], never>> {
  const items = await repo.listAll();
  return ok(items);
}

export async function recordExchangeRate(
  repo: ExchangeRateRepository,
  input: RecordExchangeRateInput,
  today: string = todayVenezuelaIsoDate(),
): Promise<
  | Result<ExchangeRate, "DUPLICATE_EXCHANGE_RATE">
  | ValidationFailure<ExchangeRateField, ExchangeRateIssueCode>
> {
  const validated = validateRecordExchangeRate(input, today);
  if (!validated.ok) {
    return validated;
  }

  const existing = await repo.findByDate(validated.value.effectiveDate);
  if (existing) {
    return err("DUPLICATE_EXCHANGE_RATE");
  }

  const created = await repo.create(validated.value);
  return ok(created);
}

export async function updateExchangeRate(
  repo: ExchangeRateRepository,
  id: string,
  rawRate: string,
): Promise<
  | Result<ExchangeRate, "EXCHANGE_RATE_NOT_FOUND" | "EXCHANGE_RATE_FROZEN">
  | ValidationFailure<"rate", "INVALID_RATE" | "NON_POSITIVE_RATE">
> {
  const validated = validateUpdateExchangeRate(rawRate);
  if (!validated.ok) {
    return validated;
  }

  const existing = await repo.findById(id);
  if (!existing) {
    return err("EXCHANGE_RATE_NOT_FOUND");
  }

  if (existing.frozen) {
    return err("EXCHANGE_RATE_FROZEN");
  }

  const updated = await repo.updateRate(id, validated.value);
  if (!updated) {
    return err("EXCHANGE_RATE_FROZEN");
  }

  return ok(updated);
}

export async function lookupEffectiveExchangeRate(
  repo: ExchangeRateRepository,
  date: string,
): Promise<Result<ExchangeRate, "MISSING_EXCHANGE_RATE" | "INVALID_INPUT">> {
  if (!isValidIsoDate(date)) {
    return err("INVALID_INPUT");
  }

  const found = await repo.findEffectiveForDate(date);
  if (!found) {
    return err("MISSING_EXCHANGE_RATE");
  }
  return ok(found);
}

export async function freezeEffectiveExchangeRate(
  repo: ExchangeRateRepository,
  date: string,
): Promise<Result<ExchangeRate, "MISSING_EXCHANGE_RATE">> {
  const frozen = await repo.freezeEffectiveForDate(date);
  if (!frozen) {
    return err("MISSING_EXCHANGE_RATE");
  }
  return ok(frozen);
}
