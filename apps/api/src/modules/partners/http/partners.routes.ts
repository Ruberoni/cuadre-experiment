import {
  apiErrorSchema,
  createPartnerRequestSchema,
  listPartnersQuerySchema,
  listPartnersResponseSchema,
  type PartnerDto,
  type PartnerType,
  partnerResponseSchema,
  type Role,
  updatePartnerRequestSchema,
} from "@cuadre/contracts";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import type { AppEnv } from "../../../auth/middleware.ts";
import { can } from "../../../auth/rbac.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import {
  createPartner,
  getPartner,
  listPartners,
  updatePartner,
} from "../application/use-cases.ts";
import type { Partner } from "../domain/partner.ts";
import { createDrizzlePartnerRepository } from "../infrastructure/drizzle-partner-repository.ts";

function toDto(partner: Partner): PartnerDto {
  return {
    id: partner.id,
    rif: partner.rif,
    legalName: partner.legalName,
    isSupplier: partner.isSupplier,
    isCustomer: partner.isCustomer,
    address: partner.address,
    phone: partner.phone,
    email: partner.email,
    createdAt: partner.createdAt.toISOString(),
    updatedAt: partner.updatedAt.toISOString(),
  };
}

function canReadPartner(role: Role, partner: Partner): boolean {
  if (partner.isSupplier && can(role, "suppliers", "read")) return true;
  if (partner.isCustomer && can(role, "customers", "read")) return true;
  return false;
}

function canWritePartnerFlags(role: Role, isSupplier: boolean, isCustomer: boolean): boolean {
  if (isSupplier && !can(role, "suppliers", "write")) return false;
  if (isCustomer && !can(role, "customers", "write")) return false;
  return can(role, "suppliers", "write") || can(role, "customers", "write");
}

const idParamSchema = z.object({
  id: z.string().uuid(),
});

const listPartnersRoute = createRoute({
  method: "get",
  path: "/api/partners",
  tags: ["Partners"],
  request: {
    query: listPartnersQuerySchema,
  },
  responses: {
    200: {
      description: "List of partners visible to current role",
      content: { "application/json": { schema: listPartnersResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getPartnerRoute = createRoute({
  method: "get",
  path: "/api/partners/{id}",
  tags: ["Partners"],
  request: {
    params: idParamSchema,
  },
  responses: {
    200: {
      description: "Partner detail",
      content: { "application/json": { schema: partnerResponseSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createPartnerRoute = createRoute({
  method: "post",
  path: "/api/partners",
  tags: ["Partners"],
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createPartnerRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Partner created",
      content: { "application/json": { schema: partnerResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Duplicate RIF",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updatePartnerRoute = createRoute({
  method: "patch",
  path: "/api/partners/{id}",
  tags: ["Partners"],
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updatePartnerRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Partner updated",
      content: { "application/json": { schema: partnerResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Duplicate RIF",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createPartnersRoutes(db: Database): OpenAPIHono<AppEnv> {
  const app = new OpenAPIHono<AppEnv>({
    defaultHook: (result, c) => {
      if (!result.success) {
        const issues = result.error.issues.map((issue) => ({
          field: issue.path.join(".") || "body",
          code: issue.code,
        }));
        return c.json({ error: "VALIDATION_ERROR", issues }, 400);
      }
      return undefined;
    },
  });

  app.openapi(listPartnersRoute, async (c) => {
    const user = c.get("user");
    const canSuppliers = can(user.role, "suppliers", "read");
    const canCustomers = can(user.role, "customers", "read");

    if (!canSuppliers && !canCustomers) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    const query = c.req.valid("query");
    let effectiveType: PartnerType | undefined = query.type;

    if (query.type === "supplier" && !canSuppliers) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }
    if (query.type === "customer" && !canCustomers) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    if (!effectiveType) {
      if (canSuppliers && !canCustomers) {
        effectiveType = "supplier";
      } else if (canCustomers && !canSuppliers) {
        effectiveType = "customer";
      }
    }

    const repo = createDrizzlePartnerRepository(db);
    const result = await listPartners(repo, {
      search: query.search,
      type: effectiveType,
    });
    if (!result.ok) {
      return c.json({ error: "INTERNAL_ERROR" }, 403);
    }
    return c.json({ items: result.value.map(toDto) }, 200);
  });

  app.openapi(getPartnerRoute, async (c) => {
    const user = c.get("user");
    const { id } = c.req.valid("param");
    const repo = createDrizzlePartnerRepository(db);
    const result = await getPartner(repo, id);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    if (!canReadPartner(user.role, result.value)) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  app.openapi(createPartnerRoute, async (c) => {
    const user = c.get("user");
    const body = c.req.valid("json");

    if (!canWritePartnerFlags(user.role, body.isSupplier, body.isCustomer)) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    const repo = createDrizzlePartnerRepository(db);
    const result = await createPartner(repo, body);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 201);
  });

  app.openapi(updatePartnerRoute, async (c) => {
    const user = c.get("user");
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");

    const repo = createDrizzlePartnerRepository(db);
    const existing = await repo.findById(id);
    if (!existing) {
      return c.json({ error: "PARTNER_NOT_FOUND" }, 404);
    }

    const nextIsSupplier = body.isSupplier ?? existing.isSupplier;
    const nextIsCustomer = body.isCustomer ?? existing.isCustomer;

    // Must have write permission for both existing partner roles and resulting roles
    if (
      !canWritePartnerFlags(user.role, existing.isSupplier, existing.isCustomer) ||
      !canWritePartnerFlags(user.role, nextIsSupplier, nextIsCustomer)
    ) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    const result = await updatePartner(repo, id, body);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  return app;
}
