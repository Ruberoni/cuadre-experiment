import type { Currency } from "./currency.ts";
import { err, ok, type Result } from "./result.ts";
import { divRoundHalfAwayFromZero } from "./rounding.ts";

export type Money = {
  readonly amountMinor: number;
  readonly currency: Currency;
};

export type MoneyError =
  | "INVALID_MINOR_AMOUNT"
  | "INVALID_MONEY_STRING"
  | "CURRENCY_MISMATCH"
  | "MONEY_OVERFLOW"
  | "DIVISION_BY_ZERO";

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

function bigintToSafeMinor(value: bigint, currency: Currency): Result<Money, "MONEY_OVERFLOW"> {
  if (value > MAX_SAFE_BIGINT || value < MIN_SAFE_BIGINT) {
    return err("MONEY_OVERFLOW");
  }
  const normalized = Number(value);
  return ok({
    amountMinor: Object.is(normalized, -0) ? 0 : normalized,
    currency,
  });
}

export function createMoney(
  amountMinor: number,
  currency: Currency,
): Result<Money, "INVALID_MINOR_AMOUNT"> {
  if (!Number.isSafeInteger(amountMinor)) {
    return err("INVALID_MINOR_AMOUNT");
  }
  return ok({
    amountMinor: Object.is(amountMinor, -0) ? 0 : amountMinor,
    currency,
  });
}

export function zeroMoney(currency: Currency): Money {
  return { amountMinor: 0, currency };
}

/**
 * Parses a canonical decimal string (dot separator, optional sign, any number of decimals)
 * into Money rounded half away from zero to minor units (2 decimal places).
 */
export function moneyFromDecimalString(
  raw: string,
  currency: Currency,
): Result<Money, "INVALID_MONEY_STRING" | "MONEY_OVERFLOW"> {
  const trimmed = raw.trim();
  const match = /^([+-])?(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    return err("INVALID_MONEY_STRING");
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const intPart = match[2] ?? "0";
  const fracPart = match[3] ?? "";

  const scale = 10n ** BigInt(fracPart.length);
  const unscaled = BigInt(intPart) * scale + (fracPart.length > 0 ? BigInt(fracPart) : 0n);
  const signedUnscaled = sign * unscaled;

  // Target is 2 decimal places (minor units = * 100)
  const roundedMinor = divRoundHalfAwayFromZero(signedUnscaled * 100n, scale);
  return bigintToSafeMinor(roundedMinor, currency);
}

/**
 * Formats Money as a canonical dot-decimal string (e.g. "1234.56" or "-0.05").
 * For UI display in Spanish (es-VE), use apps/web/src/lib/format instead.
 */
export function formatMoneyCanonical(money: Money): string {
  const isNegative = money.amountMinor < 0;
  const abs = Math.abs(money.amountMinor);
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const sign = isNegative ? "-" : "";
  return `${sign}${major}.${String(minor).padStart(2, "0")}`;
}

export function addMoney(
  a: Money,
  b: Money,
): Result<Money, "CURRENCY_MISMATCH" | "MONEY_OVERFLOW"> {
  if (a.currency !== b.currency) {
    return err("CURRENCY_MISMATCH");
  }
  return bigintToSafeMinor(BigInt(a.amountMinor) + BigInt(b.amountMinor), a.currency);
}

export function subtractMoney(
  a: Money,
  b: Money,
): Result<Money, "CURRENCY_MISMATCH" | "MONEY_OVERFLOW"> {
  if (a.currency !== b.currency) {
    return err("CURRENCY_MISMATCH");
  }
  return bigintToSafeMinor(BigInt(a.amountMinor) - BigInt(b.amountMinor), a.currency);
}

export function negateMoney(money: Money): Result<Money, "MONEY_OVERFLOW"> {
  return bigintToSafeMinor(-BigInt(money.amountMinor), money.currency);
}

/**
 * Multiplies Money by a rational factor (numerator / denominator) using BigInt
 * and rounds half away from zero to minor units.
 */
export function multiplyMoneyByRatio(
  money: Money,
  numerator: bigint,
  denominator: bigint,
): Result<Money, "DIVISION_BY_ZERO" | "MONEY_OVERFLOW"> {
  if (denominator === 0n) {
    return err("DIVISION_BY_ZERO");
  }
  const scaled = divRoundHalfAwayFromZero(BigInt(money.amountMinor) * numerator, denominator);
  return bigintToSafeMinor(scaled, money.currency);
}

/**
 * Computes percentage of Money (e.g., percentage = 16 for 16% IVA, or 3 for 3% IGTF),
 * rounding half away from zero to minor units.
 */
export function percentageOfMoney(
  money: Money,
  percentInteger: number,
): Result<Money, "INVALID_MINOR_AMOUNT" | "MONEY_OVERFLOW"> {
  if (!Number.isSafeInteger(percentInteger)) {
    return err("INVALID_MINOR_AMOUNT");
  }
  const scaled = divRoundHalfAwayFromZero(BigInt(money.amountMinor) * BigInt(percentInteger), 100n);
  return bigintToSafeMinor(scaled, money.currency);
}

export function sumMoney(
  amounts: readonly Money[],
  currency: Currency,
): Result<Money, "CURRENCY_MISMATCH" | "MONEY_OVERFLOW"> {
  let total = 0n;
  for (const item of amounts) {
    if (item.currency !== currency) {
      return err("CURRENCY_MISMATCH");
    }
    total += BigInt(item.amountMinor);
  }
  return bigintToSafeMinor(total, currency);
}

export function moneyEquals(a: Money, b: Money): boolean {
  return a.currency === b.currency && a.amountMinor === b.amountMinor;
}

export function compareMoney(a: Money, b: Money): Result<-1 | 0 | 1, "CURRENCY_MISMATCH"> {
  if (a.currency !== b.currency) {
    return err("CURRENCY_MISMATCH");
  }
  if (a.amountMinor < b.amountMinor) return ok(-1);
  if (a.amountMinor > b.amountMinor) return ok(1);
  return ok(0);
}
