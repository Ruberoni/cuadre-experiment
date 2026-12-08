export const CURRENCIES = ["USD", "VES"] as const;

export type Currency = (typeof CURRENCIES)[number];

export const FUNCTIONAL_CURRENCY: Currency = "USD";

export function isCurrency(value: string): value is Currency {
  return value === "USD" || value === "VES";
}
