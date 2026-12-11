import { err, ok, type Result } from "./result.ts";
import { divRoundHalfAwayFromZero } from "./rounding.ts";

export const QUANTITY_DECIMALS = 3;
export const QUANTITY_SCALE = 1000n;

export type QuantityError = "INVALID_QUANTITY" | "DECIMALS_NOT_ALLOWED" | "NON_POSITIVE_QUANTITY";

/**
 * Validates an integer milli-unit quantity (quantity * 1000).
 * Whole-number units (UNIT, BOX, BULK) require multiples of 1000.
 * Fractional units (KILOGRAM, LITER) allow up to 3 decimals (any integer milli-unit).
 */
export function validateQuantityMilli(
  quantityMilli: bigint,
  allowDecimals: boolean,
  options?: { readonly allowZero?: boolean },
): Result<bigint, "NON_POSITIVE_QUANTITY" | "DECIMALS_NOT_ALLOWED"> {
  const allowZero = options?.allowZero ?? false;
  if (allowZero ? quantityMilli < 0n : quantityMilli <= 0n) {
    return err("NON_POSITIVE_QUANTITY");
  }
  if (!allowDecimals && quantityMilli % QUANTITY_SCALE !== 0n) {
    return err("DECIMALS_NOT_ALLOWED");
  }
  return ok(quantityMilli);
}

/**
 * Parses a canonical dot-decimal quantity string into integer milli-units.
 */
export function parseQuantityMilli(
  raw: string,
  allowDecimals: boolean,
  options?: { readonly allowZero?: boolean },
): Result<bigint, QuantityError> {
  const trimmed = raw.trim();
  const match = /^(\d+)(?:\.(\d+))?$/.exec(trimmed);
  if (!match) {
    return err("INVALID_QUANTITY");
  }

  const intPart = match[1] ?? "0";
  const fracPart = match[2] ?? "";

  if (fracPart.length > QUANTITY_DECIMALS) {
    return err("INVALID_QUANTITY");
  }

  const paddedFrac = fracPart.padEnd(QUANTITY_DECIMALS, "0");
  const milli = BigInt(intPart) * QUANTITY_SCALE + BigInt(paddedFrac);

  return validateQuantityMilli(milli, allowDecimals, options);
}

/**
 * Formats integer milli-units as a canonical dot-decimal string.
 */
export function formatQuantityCanonical(quantityMilli: bigint, allowDecimals: boolean): string {
  const isNeg = quantityMilli < 0n;
  const abs = isNeg ? -quantityMilli : quantityMilli;
  const intPart = abs / QUANTITY_SCALE;
  const fracPart = abs % QUANTITY_SCALE;
  const sign = isNeg ? "-" : "";

  if (!allowDecimals && fracPart === 0n) {
    return `${sign}${intPart.toString()}`;
  }
  const fracStr = fracPart.toString().padStart(QUANTITY_DECIMALS, "0").replace(/0+$/, "");
  if (fracStr.length === 0) {
    return `${sign}${intPart.toString()}`;
  }
  return `${sign}${intPart.toString()}.${fracStr}`;
}

/**
 * Computes line subtotal in minor units: round_half_away_from_zero(unitCostMinor * quantityMilli / 1000).
 */
export function computeLineSubtotalMinor(unitCostMinor: bigint, quantityMilli: bigint): bigint {
  return divRoundHalfAwayFromZero(unitCostMinor * quantityMilli, QUANTITY_SCALE);
}
