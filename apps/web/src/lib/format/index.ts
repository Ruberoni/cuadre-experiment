import {
  type Currency,
  err,
  type Money,
  moneyFromDecimalString,
  parseQuantityMilli,
  parseRate,
  QUANTITY_DECIMALS,
  QUANTITY_SCALE,
  RATE_DECIMALS,
  RATE_SCALE,
  type Rate,
  type Result,
} from "@cuadre/shared-kernel";

function insertThousandsDots(digits: string): string {
  return digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

/**
 * Formats integer minor units as es-VE decimal string without currency symbol.
 * Example: 123456 -> "1.234,56", -50 -> "-0,50".
 */
export function formatMinorEsVe(amountMinor: number): string {
  const isNegative = amountMinor < 0;
  const abs = Math.abs(Math.trunc(amountMinor));
  const major = Math.floor(abs / 100);
  const minor = abs % 100;
  const formattedMajor = insertThousandsDots(String(major));
  const formattedMinor = String(minor).padStart(2, "0");
  return `${isNegative ? "-" : ""}${formattedMajor},${formattedMinor}`;
}

export function currencySymbol(currency: Currency): string {
  return currency === "USD" ? "$" : "Bs.";
}

/**
 * Formats Money in es-VE with canonical UI symbols ($ and Bs.).
 * Example: { amountMinor: 123456, currency: "USD" } -> "$ 1.234,56".
 */
export function formatMoney(money: Money): string {
  const isNegative = money.amountMinor < 0;
  const absFormatted = formatMinorEsVe(Math.abs(money.amountMinor));
  const symbol = currencySymbol(money.currency);
  return `${isNegative ? "-" : ""}${symbol} ${absFormatted}`;
}

/**
 * Parses an es-VE money input (e.g. "1.234,56", "12,5", "100") into Money.
 * Rejects more than 2 decimal digits and malformed thousand separators.
 */
export function parseMoneyInputEsVe(
  raw: string,
  currency: Currency,
): Result<Money, "INVALID_AMOUNT" | "MONEY_OVERFLOW"> {
  const cleaned = raw
    .trim()
    .replace(/^(?:Bs\.?|\$)\s*/i, "")
    .trim();

  if (cleaned.length === 0) {
    return err("INVALID_AMOUNT");
  }

  // Accept either plain digits or valid es-VE dot-grouped thousands, optional comma + 1..2 decimals
  const esVeMatch = /^([+-])?(?:(\d{1,3}(?:\.\d{3})+)|(\d+))(?:,(\d{1,2}))?$/.exec(cleaned);
  if (!esVeMatch) {
    return err("INVALID_AMOUNT");
  }

  const sign = esVeMatch[1] ?? "";
  const intPart = (esVeMatch[2] ?? esVeMatch[3] ?? "0").replaceAll(".", "");
  const fracPart = esVeMatch[4];
  const canonical = fracPart !== undefined ? `${sign}${intPart}.${fracPart}` : `${sign}${intPart}`;

  const parsed = moneyFromDecimalString(canonical, currency);
  if (!parsed.ok) {
    return parsed.error === "MONEY_OVERFLOW" ? err("MONEY_OVERFLOW") : err("INVALID_AMOUNT");
  }
  return parsed;
}

/**
 * Formats an exact 8-decimal BCV Rate in es-VE (e.g. "36,50000000").
 */
export function formatRateEsVe(rate: Rate): string {
  const intPart = rate.scaled / RATE_SCALE;
  const fracPart = rate.scaled % RATE_SCALE;
  const formattedInt = insertThousandsDots(intPart.toString());
  const formattedFrac = fracPart.toString().padStart(RATE_DECIMALS, "0");
  return `${formattedInt},${formattedFrac}`;
}

/**
 * Formats a canonical dot-decimal BCV rate string (e.g. "36.50000000") in es-VE ("36,50000000").
 */
export function formatRateStringEsVe(canonicalRate: string): string {
  const parsed = parseRate(canonicalRate);
  if (!parsed.ok) return canonicalRate;
  return formatRateEsVe(parsed.value);
}

/**
 * Parses an es-VE BCV rate input (e.g. "36,50", "40,12345678", "1.234,5") into a Rate.
 */
export function parseRateInputEsVe(
  raw: string,
): Result<Rate, "INVALID_RATE" | "NON_POSITIVE_RATE"> {
  const cleaned = raw
    .trim()
    .replace(/^Bs\.?\s*/i, "")
    .trim();
  const esVeMatch = /^(?:(\d{1,3}(?:\.\d{3})+)|(\d+))(?:,(\d{1,8}))?$/.exec(cleaned);
  if (!esVeMatch) {
    return err("INVALID_RATE");
  }
  const intPart = (esVeMatch[1] ?? esVeMatch[2] ?? "0").replaceAll(".", "");
  const fracPart = esVeMatch[3];
  const canonical = fracPart !== undefined ? `${intPart}.${fracPart}` : intPart;
  return parseRate(canonical);
}

/**
 * Formats integer milli-unit quantity in es-VE (e.g. 10000 -> "10", 2375 -> "2,375").
 */
export function formatQuantityEsVe(quantityMilli: number, allowDecimals: boolean): string {
  const milli = BigInt(Math.trunc(quantityMilli));
  const isNeg = milli < 0n;
  const abs = isNeg ? -milli : milli;
  const intPart = abs / QUANTITY_SCALE;
  const fracPart = abs % QUANTITY_SCALE;
  const formattedInt = insertThousandsDots(intPart.toString());
  const sign = isNeg ? "-" : "";

  if (!allowDecimals && fracPart === 0n) {
    return `${sign}${formattedInt}`;
  }
  const fracStr = fracPart.toString().padStart(QUANTITY_DECIMALS, "0").replace(/0+$/, "");
  if (fracStr.length === 0) {
    return `${sign}${formattedInt}`;
  }
  return `${sign}${formattedInt},${fracStr}`;
}

/**
 * Parses an es-VE quantity input into integer milli-units.
 */
export function parseQuantityInputEsVe(
  raw: string,
  allowDecimals: boolean,
  options?: { readonly allowZero?: boolean },
): Result<number, "INVALID_QUANTITY" | "DECIMALS_NOT_ALLOWED" | "NON_POSITIVE_QUANTITY"> {
  const cleaned = raw.trim();
  const esVeMatch = /^(?:(\d{1,3}(?:\.\d{3})+)|(\d+))(?:,(\d+))?$/.exec(cleaned);
  if (!esVeMatch) {
    return err("INVALID_QUANTITY");
  }
  const intPart = (esVeMatch[1] ?? esVeMatch[2] ?? "0").replaceAll(".", "");
  const fracPart = esVeMatch[3];
  const canonical = fracPart !== undefined ? `${intPart}.${fracPart}` : intPart;
  const parsed = parseQuantityMilli(canonical, allowDecimals, options);
  if (!parsed.ok) {
    return parsed;
  }
  return { ok: true, value: Number(parsed.value) };
}

/**
 * Formats a date (ISO YYYY-MM-DD, ISO timestamp, or Date) as dd/mm/aaaa.
 */
export function formatDateEsVe(input: string | Date): string {
  if (typeof input === "string") {
    const dateOnly = /^(\d{4})-(\d{2})-(\d{2})/.exec(input.trim());
    if (dateOnly) {
      return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
    }
    const parsed = new Date(input);
    if (Number.isNaN(parsed.getTime())) {
      return input;
    }
    const day = String(parsed.getDate()).padStart(2, "0");
    const month = String(parsed.getMonth() + 1).padStart(2, "0");
    const year = parsed.getFullYear();
    return `${day}/${month}/${year}`;
  }

  const day = String(input.getDate()).padStart(2, "0");
  const month = String(input.getMonth() + 1).padStart(2, "0");
  const year = input.getFullYear();
  return `${day}/${month}/${year}`;
}
