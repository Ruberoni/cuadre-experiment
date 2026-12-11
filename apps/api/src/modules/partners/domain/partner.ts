import {
  invalid,
  ok,
  type Result,
  type ValidationFailure,
  type ValidationIssue,
} from "@cuadre/shared-kernel";
import { parseRif } from "./rif.ts";

export type Partner = {
  readonly id: string;
  readonly rif: string;
  readonly legalName: string;
  readonly isSupplier: boolean;
  readonly isCustomer: boolean;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type PartnerInput = {
  readonly rif: string;
  readonly legalName: string;
  readonly isSupplier: boolean;
  readonly isCustomer: boolean;
  readonly address?: string | null | undefined;
  readonly phone?: string | null | undefined;
  readonly email?: string | null | undefined;
};

export type ValidatedPartnerInput = {
  readonly rif: string;
  readonly legalName: string;
  readonly isSupplier: boolean;
  readonly isCustomer: boolean;
  readonly address: string | null;
  readonly phone: string | null;
  readonly email: string | null;
};

export type PartnerField = "rif" | "legalName" | "role" | "address" | "phone" | "email";

export type PartnerIssueCode =
  | "REQUIRED"
  | "TOO_LONG"
  | "INVALID_RIF_FORMAT"
  | "INVALID_RIF_CHECK_DIGIT"
  | "PARTNER_TYPE_REQUIRED"
  | "INVALID_EMAIL";

const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeOptional(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

export function validatePartnerInput(
  input: PartnerInput,
): Result<ValidatedPartnerInput, never> | ValidationFailure<PartnerField, PartnerIssueCode> {
  const issues: ValidationIssue<PartnerField, PartnerIssueCode>[] = [];

  const parsedRif = parseRif(input.rif);
  if (!parsedRif.ok) {
    issues.push({ field: "rif", code: parsedRif.error });
  }

  const legalName = input.legalName.trim();
  if (legalName.length === 0) {
    issues.push({ field: "legalName", code: "REQUIRED" });
  } else if (legalName.length > 160) {
    issues.push({ field: "legalName", code: "TOO_LONG" });
  }

  if (!input.isSupplier && !input.isCustomer) {
    issues.push({ field: "role", code: "PARTNER_TYPE_REQUIRED" });
  }

  const address = normalizeOptional(input.address);
  if (address && address.length > 240) {
    issues.push({ field: "address", code: "TOO_LONG" });
  }

  const phone = normalizeOptional(input.phone);
  if (phone && phone.length > 40) {
    issues.push({ field: "phone", code: "TOO_LONG" });
  }

  const email = normalizeOptional(input.email);
  if (email) {
    if (email.length > 120) {
      issues.push({ field: "email", code: "TOO_LONG" });
    } else if (!SIMPLE_EMAIL_RE.test(email)) {
      issues.push({ field: "email", code: "INVALID_EMAIL" });
    }
  }

  if (issues.length > 0 || !parsedRif.ok) {
    return invalid(issues);
  }

  return ok({
    rif: parsedRif.value,
    legalName,
    isSupplier: input.isSupplier,
    isCustomer: input.isCustomer,
    address,
    phone,
    email,
  });
}
