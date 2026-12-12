import type { DbExecutor } from "../../db/client.ts";
import {
  createPartner,
  getCustomer,
  getPartner,
  getSupplier,
  listPartners,
} from "./application/use-cases.ts";
import type { Partner, PartnerInput } from "./domain/partner.ts";
import { createPartnersRoutes } from "./http/partners.routes.ts";
import { createDrizzlePartnerRepository } from "./infrastructure/drizzle-partner-repository.ts";

export { createPartnersRoutes, type Partner, type PartnerInput };

export function listAllPartners(db: DbExecutor) {
  return listPartners(createDrizzlePartnerRepository(db));
}

export function getPartnerById(db: DbExecutor, id: string) {
  return getPartner(createDrizzlePartnerRepository(db), id);
}

export function getSupplierById(db: DbExecutor, id: string) {
  return getSupplier(createDrizzlePartnerRepository(db), id);
}

export function getCustomerById(db: DbExecutor, id: string) {
  return getCustomer(createDrizzlePartnerRepository(db), id);
}

export function createMasterPartner(db: DbExecutor, input: PartnerInput) {
  return createPartner(createDrizzlePartnerRepository(db), input);
}
