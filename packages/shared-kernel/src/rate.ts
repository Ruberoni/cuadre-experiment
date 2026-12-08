import type { Currency } from "./currency.ts";
import type { Money } from "./money.ts";
import { err, ok, type Result } from "./result.ts";
import { divRoundHalfAwayFromZero } from "./rounding.ts";

export const RATE_DECIMALS = 8;
export const RATE_SCALE = 100_000_000n;

/**
 * Exact exchange rate: VES per 1 USD with 8 decimal places (ADR-005).
 * Stored as scaled bigint (`rate * 10^8`), strictly positive.
 */
export type Rate = {
  readonly scaled: bigint;
};

export type RateError = "INVALID_RATE" | "NON_POSITIVE_RATE";

const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);
const MIN_SAFE_BIGINT = BigInt(Number.MIN_SAFE_INTEGER);

/**
 * Parses a canonical decimal string (dot separator, up to 8 decimals) into a Rate.
 */
export function parseRate(raw: string): Result<Rate, RateError> {
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(\d{1,8}))?$/.exec(trimmed);
  if (!match) {
    return err("INVALID_RATE");
  }

  const intPart = match[1] ?? "0";
  const fracPart = (match[2] ?? "").padEnd(RATE_DECIMALS, "0");
  const scaled = BigInt(intPart) * RATE_SCALE + BigInt(fracPart);

  if (scaled <= 0n) {
    return err("NON_POSITIVE_RATE");
  }

  return ok({ scaled });
}

export function createRateFromScaled(scaled: bigint): Result<Rate, "NON_POSITIVE_RATE"> {
  if (scaled <= 0n) {
    return err("NON_POSITIVE_RATE");
  }
  return ok({ scaled });
}

/**
 * Formats Rate as canonical 8-decimal string (e.g. "36.50000000").
 */
export function formatRateCanonical(rate: Rate): string {
  const intPart = rate.scaled / RATE_SCALE;
  const fracPart = rate.scaled % RATE_SCALE;
  return `${intPart.toString()}.${fracPart.toString().padStart(RATE_DECIMALS, "0")}`;
}

export function rateEquals(a: Rate, b: Rate): boolean {
  return a.scaled === b.scaled;
}

export function convertUsdToVes(
  usd: Money,
  rate: Rate,
): Result<Money, "CURRENCY_MISMATCH" | "MONEY_OVERFLOW"> {
  if (usd.currency !== "USD") {
    return err("CURRENCY_MISMATCH");
  }
  const vesMinor = divRoundHalfAwayFromZero(BigInt(usd.amountMinor) * rate.scaled, RATE_SCALE);
  if (vesMinor > MAX_SAFE_BIGINT || vesMinor < MIN_SAFE_BIGINT) {
    return err("MONEY_OVERFLOW");
  }
  const normalized = Number(vesMinor);
  return ok({
    amountMinor: Object.is(normalized, -0) ? 0 : normalized,
    currency: "VES",
  });
}

export function convertVesToUsd(
  ves: Money,
  rate: Rate,
): Result<Money, "CURRENCY_MISMATCH" | "MONEY_OVERFLOW"> {
  if (ves.currency !== "VES") {
    return err("CURRENCY_MISMATCH");
  }
  const usdMinor = divRoundHalfAwayFromZero(BigInt(ves.amountMinor) * RATE_SCALE, rate.scaled);
  if (usdMinor > MAX_SAFE_BIGINT || usdMinor < MIN_SAFE_BIGINT) {
    return err("MONEY_OVERFLOW");
  }
  const normalized = Number(usdMinor);
  return ok({
    amountMinor: Object.is(normalized, -0) ? 0 : normalized,
    currency: "USD",
  });
}

export function convertMoney(
  amount: Money,
  targetCurrency: Currency,
  rate: Rate,
): Result<Money, "MONEY_OVERFLOW"> {
  if (amount.currency === targetCurrency) {
    return ok(amount);
  }
  if (amount.currency === "USD" && targetCurrency === "VES") {
    const res = convertUsdToVes(amount, rate);
    return res.ok ? res : err("MONEY_OVERFLOW");
  }
  const res = convertVesToUsd(amount, rate);
  return res.ok ? res : err("MONEY_OVERFLOW");
}
