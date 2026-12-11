import { err, ok, type Result } from "@cuadre/shared-kernel";

export const RIF_PREFIXES = ["V", "E", "J", "P", "G"] as const;
export type RifPrefix = (typeof RIF_PREFIXES)[number];

const PREFIX_WEIGHT: Readonly<Record<RifPrefix, number>> = {
  V: 1,
  E: 2,
  J: 3,
  P: 4,
  G: 5,
};

const BODY_WEIGHTS = [3, 2, 7, 6, 5, 4, 3, 2] as const;

export type RifError = "INVALID_RIF_FORMAT" | "INVALID_RIF_CHECK_DIGIT";

/**
 * Computes the SENIAT modulo-11 check digit for a Venezuelan RIF prefix + 8-digit body.
 */
export function computeRifCheckDigit(prefix: RifPrefix, bodyDigits: string): number {
  let sum = PREFIX_WEIGHT[prefix] * 4;
  for (let i = 0; i < 8; i++) {
    const digit = Number(bodyDigits[i]);
    const weight = BODY_WEIGHTS[i] ?? 0;
    sum += digit * weight;
  }
  const remainder = sum % 11;
  const check = 11 - remainder;
  return check >= 10 ? 0 : check;
}

/**
 * Normalizes and validates a Venezuelan RIF (e.g. "J-12345678-9" or "j123456789").
 * Returns the canonical uppercase hyphenated form (`X-DDDDDDDD-C`).
 */
export function parseRif(raw: string): Result<string, RifError> {
  const cleaned = raw.trim().toUpperCase().replaceAll(/\s+/g, "");
  const match = /^([VEJGP])-?(\d{8})-?(\d)$/.exec(cleaned);
  if (!match) {
    return err("INVALID_RIF_FORMAT");
  }

  const prefix = match[1] as RifPrefix;
  const body = match[2] ?? "";
  const providedCheck = Number(match[3]);
  const expectedCheck = computeRifCheckDigit(prefix, body);

  if (providedCheck !== expectedCheck) {
    return err("INVALID_RIF_CHECK_DIGIT");
  }

  return ok(`${prefix}-${body}-${expectedCheck}`);
}
