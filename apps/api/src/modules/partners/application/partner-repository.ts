import type { PartnerType } from "@cuadre/contracts";
import type { Partner, ValidatedPartnerInput } from "../domain/partner.ts";

export interface PartnerRepository {
  list(filters?: {
    readonly search?: string | undefined;
    readonly type?: PartnerType | undefined;
  }): Promise<readonly Partner[]>;
  findById(id: string): Promise<Partner | null>;
  findByRif(rif: string): Promise<Partner | null>;
  create(input: ValidatedPartnerInput): Promise<Partner>;
  update(id: string, input: ValidatedPartnerInput): Promise<Partner | null>;
}
