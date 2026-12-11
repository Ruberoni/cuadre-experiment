/**
 * Company fiscal configuration (docs/PLAN.md, ADR-006).
 * Single-company MVP: legal name, RIF, address, and SpecialTaxpayer IGTF settings come from config.
 */
export type CompanyConfig = {
  readonly legalName: string;
  readonly rif: string;
  readonly address: string;
  readonly specialTaxpayer: boolean;
  readonly igtfRatePercent: number;
};

export const DEFAULT_COMPANY_CONFIG: CompanyConfig = {
  legalName: "Distribuidora Cuadre C.A.",
  rif: "J-40123456-9",
  address: "Av. Principal de Boleíta Norte, Edif. Cuadre, Caracas, Venezuela",
  specialTaxpayer: true,
  igtfRatePercent: 3,
};

export function getCompanyConfig(): CompanyConfig {
  const specialRaw = process.env.COMPANY_SPECIAL_TAXPAYER?.trim().toLowerCase();
  const specialTaxpayer =
    specialRaw === undefined
      ? DEFAULT_COMPANY_CONFIG.specialTaxpayer
      : specialRaw !== "false" && specialRaw !== "0";

  const igtfRaw = process.env.IGTF_RATE_PERCENT?.trim();
  const parsedIgtf = igtfRaw !== undefined ? Number.parseInt(igtfRaw, 10) : Number.NaN;
  const igtfRatePercent =
    Number.isSafeInteger(parsedIgtf) && parsedIgtf >= 0 && parsedIgtf <= 100
      ? parsedIgtf
      : DEFAULT_COMPANY_CONFIG.igtfRatePercent;

  return {
    legalName: process.env.COMPANY_LEGAL_NAME?.trim() || DEFAULT_COMPANY_CONFIG.legalName,
    rif: process.env.COMPANY_RIF?.trim() || DEFAULT_COMPANY_CONFIG.rif,
    address: process.env.COMPANY_ADDRESS?.trim() || DEFAULT_COMPANY_CONFIG.address,
    specialTaxpayer,
    igtfRatePercent,
  };
}
