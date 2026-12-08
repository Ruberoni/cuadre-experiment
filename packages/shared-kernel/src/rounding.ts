/**
 * Divides two bigints and rounds half away from zero (ADR-005).
 * Commercial rounding: 0.5 -> 1, -0.5 -> -1.
 */
export function divRoundHalfAwayFromZero(numerator: bigint, denominator: bigint): bigint {
  if (denominator === 0n) {
    throw new RangeError("Division by zero");
  }

  let num = numerator;
  let den = denominator;
  if (den < 0n) {
    num = -num;
    den = -den;
  }

  const quotient = num / den;
  const remainder = num % den;
  const absRemainder = remainder < 0n ? -remainder : remainder;

  if (absRemainder * 2n >= den) {
    return num >= 0n ? quotient + 1n : quotient - 1n;
  }

  return quotient;
}
