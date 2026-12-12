import type { PartnerType } from "@cuadre/contracts";
import { err, ok, type Result, type ValidationFailure } from "@cuadre/shared-kernel";
import {
  type Partner,
  type PartnerField,
  type PartnerInput,
  type PartnerIssueCode,
  validatePartnerInput,
} from "../domain/partner.ts";
import type { PartnerRepository } from "./partner-repository.ts";

export async function listPartners(
  repo: PartnerRepository,
  filters?: { readonly search?: string | undefined; readonly type?: PartnerType | undefined },
): Promise<Result<readonly Partner[], never>> {
  const items = await repo.list(filters);
  return ok(items);
}

export async function getPartner(
  repo: PartnerRepository,
  id: string,
): Promise<Result<Partner, "PARTNER_NOT_FOUND">> {
  const partner = await repo.findById(id);
  if (!partner) {
    return err("PARTNER_NOT_FOUND");
  }
  return ok(partner);
}

export async function getSupplier(
  repo: PartnerRepository,
  id: string,
): Promise<Result<Partner, "PARTNER_NOT_FOUND" | "PARTNER_NOT_SUPPLIER">> {
  const partner = await repo.findById(id);
  if (!partner) {
    return err("PARTNER_NOT_FOUND");
  }
  if (!partner.isSupplier) {
    return err("PARTNER_NOT_SUPPLIER");
  }
  return ok(partner);
}

export async function getCustomer(
  repo: PartnerRepository,
  id: string,
): Promise<Result<Partner, "PARTNER_NOT_FOUND" | "PARTNER_NOT_CUSTOMER">> {
  const partner = await repo.findById(id);
  if (!partner) {
    return err("PARTNER_NOT_FOUND");
  }
  if (!partner.isCustomer) {
    return err("PARTNER_NOT_CUSTOMER");
  }
  return ok(partner);
}

export async function createPartner(
  repo: PartnerRepository,
  input: PartnerInput,
): Promise<Result<Partner, "DUPLICATE_RIF"> | ValidationFailure<PartnerField, PartnerIssueCode>> {
  const validated = validatePartnerInput(input);
  if (!validated.ok) {
    return validated;
  }

  const existing = await repo.findByRif(validated.value.rif);
  if (existing) {
    return err("DUPLICATE_RIF");
  }

  const created = await repo.create(validated.value);
  return ok(created);
}

export type UpdatePartnerPatch = {
  readonly rif?: string | undefined;
  readonly legalName?: string | undefined;
  readonly isSupplier?: boolean | undefined;
  readonly isCustomer?: boolean | undefined;
  readonly address?: string | null | undefined;
  readonly phone?: string | null | undefined;
  readonly email?: string | null | undefined;
};

export async function updatePartner(
  repo: PartnerRepository,
  id: string,
  patch: UpdatePartnerPatch,
): Promise<
  | Result<Partner, "PARTNER_NOT_FOUND" | "DUPLICATE_RIF">
  | ValidationFailure<PartnerField, PartnerIssueCode>
> {
  const existing = await repo.findById(id);
  if (!existing) {
    return err("PARTNER_NOT_FOUND");
  }

  const merged: PartnerInput = {
    rif: patch.rif ?? existing.rif,
    legalName: patch.legalName ?? existing.legalName,
    isSupplier: patch.isSupplier ?? existing.isSupplier,
    isCustomer: patch.isCustomer ?? existing.isCustomer,
    address: patch.address !== undefined ? patch.address : existing.address,
    phone: patch.phone !== undefined ? patch.phone : existing.phone,
    email: patch.email !== undefined ? patch.email : existing.email,
  };

  const validated = validatePartnerInput(merged);
  if (!validated.ok) {
    return validated;
  }

  if (validated.value.rif !== existing.rif) {
    const duplicate = await repo.findByRif(validated.value.rif);
    if (duplicate && duplicate.id !== id) {
      return err("DUPLICATE_RIF");
    }
  }

  const updated = await repo.update(id, validated.value);
  if (!updated) {
    return err("PARTNER_NOT_FOUND");
  }
  return ok(updated);
}
