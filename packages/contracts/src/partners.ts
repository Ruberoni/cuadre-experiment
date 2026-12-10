import { z } from "@hono/zod-openapi";

export const PARTNER_TYPES = ["supplier", "customer"] as const;
export const partnerTypeSchema = z.enum(PARTNER_TYPES).openapi("PartnerType");
export type PartnerType = z.infer<typeof partnerTypeSchema>;

export const partnerSchema = z
  .object({
    id: z.string().uuid(),
    rif: z.string().min(1).max(12),
    legalName: z.string().min(1).max(160),
    isSupplier: z.boolean(),
    isCustomer: z.boolean(),
    address: z.string().max(240).nullable(),
    phone: z.string().max(40).nullable(),
    email: z.string().max(120).nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Partner");

export type PartnerDto = z.infer<typeof partnerSchema>;

export const createPartnerRequestSchema = z
  .object({
    rif: z.string().trim().min(1).max(20),
    legalName: z.string().trim().min(1).max(160),
    isSupplier: z.boolean(),
    isCustomer: z.boolean(),
    address: z.string().trim().max(240).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().max(120).nullable().optional(),
  })
  .openapi("CreatePartnerRequest");

export type CreatePartnerRequest = z.infer<typeof createPartnerRequestSchema>;

export const updatePartnerRequestSchema = z
  .object({
    rif: z.string().trim().min(1).max(20).optional(),
    legalName: z.string().trim().min(1).max(160).optional(),
    isSupplier: z.boolean().optional(),
    isCustomer: z.boolean().optional(),
    address: z.string().trim().max(240).nullable().optional(),
    phone: z.string().trim().max(40).nullable().optional(),
    email: z.string().trim().max(120).nullable().optional(),
  })
  .openapi("UpdatePartnerRequest");

export type UpdatePartnerRequest = z.infer<typeof updatePartnerRequestSchema>;

export const listPartnersQuerySchema = z.object({
  search: z.string().trim().optional(),
  type: partnerTypeSchema.optional(),
});

export const listPartnersResponseSchema = z
  .object({
    items: z.array(partnerSchema),
  })
  .openapi("ListPartnersResponse");

export type ListPartnersResponse = z.infer<typeof listPartnersResponseSchema>;

export const partnerResponseSchema = z
  .object({
    item: partnerSchema,
  })
  .openapi("PartnerResponse");

export type PartnerResponse = z.infer<typeof partnerResponseSchema>;
