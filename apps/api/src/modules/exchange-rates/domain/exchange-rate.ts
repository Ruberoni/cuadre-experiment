import {
  addDaysToIsoDate,
  compareIsoDates,
  invalid,
  isValidIsoDate,
  type Ok,
  ok,
  parseRate,
  type Rate,
  todayVenezuelaIsoDate,
  type ValidationFailure,
  type ValidationIssue,
} from "@cuadre/shared-kernel";

export const MAX_DAYS_AHEAD = 7;

export type ExchangeRate = {
  readonly id: string;
  readonly effectiveDate: string;
  readonly rate: Rate;
  readonly frozen: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type ExchangeRateField = "effectiveDate" | "rate";
export type ExchangeRateIssueCode =
  | "INVALID_DATE"
  | "RATE_DATE_TOO_FAR_IN_FUTURE"
  | "INVALID_RATE"
  | "NON_POSITIVE_RATE";

export type RecordExchangeRateInput = {
  readonly effectiveDate: string;
  readonly rate: string;
};

export type ValidatedExchangeRateInput = {
  readonly effectiveDate: string;
  readonly rate: Rate;
};

export function validateRecordExchangeRate(
  input: RecordExchangeRateInput,
  today: string = todayVenezuelaIsoDate(),
): Ok<ValidatedExchangeRateInput> | ValidationFailure<ExchangeRateField, ExchangeRateIssueCode> {
  const issues: ValidationIssue<ExchangeRateField, ExchangeRateIssueCode>[] = [];

  const date = input.effectiveDate.trim();
  if (!isValidIsoDate(date)) {
    issues.push({ field: "effectiveDate", code: "INVALID_DATE" });
  } else {
    const maxAllowedDate = addDaysToIsoDate(today, MAX_DAYS_AHEAD);
    if (compareIsoDates(date, maxAllowedDate) > 0) {
      issues.push({ field: "effectiveDate", code: "RATE_DATE_TOO_FAR_IN_FUTURE" });
    }
  }

  const parsedRate = parseRate(input.rate);
  if (!parsedRate.ok) {
    issues.push({ field: "rate", code: parsedRate.error });
  }

  if (issues.length > 0 || !parsedRate.ok) {
    return invalid(issues);
  }

  return ok({
    effectiveDate: date,
    rate: parsedRate.value,
  });
}

export function validateUpdateExchangeRate(
  rawRate: string,
): Ok<Rate> | ValidationFailure<"rate", "INVALID_RATE" | "NON_POSITIVE_RATE"> {
  const parsed = parseRate(rawRate);
  if (!parsed.ok) {
    return invalid([{ field: "rate", code: parsed.error }]);
  }
  return ok(parsed.value);
}
