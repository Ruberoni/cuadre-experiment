import {
  apiErrorSchema,
  type ExchangeRateDto,
  exchangeRateResponseSchema,
  listExchangeRatesResponseSchema,
  lookupExchangeRateQuerySchema,
  recordExchangeRateRequestSchema,
  updateExchangeRateRequestSchema,
} from "@cuadre/contracts";
import { formatRateCanonical } from "@cuadre/shared-kernel";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import {
  listExchangeRates,
  lookupEffectiveExchangeRate,
  recordExchangeRate,
  updateExchangeRate,
} from "../application/use-cases.ts";
import type { ExchangeRate } from "../domain/exchange-rate.ts";
import { createDrizzleExchangeRateRepository } from "../infrastructure/drizzle-exchange-rate-repository.ts";

function toDto(item: ExchangeRate): ExchangeRateDto {
  return {
    id: item.id,
    effectiveDate: item.effectiveDate,
    rate: formatRateCanonical(item.rate),
    frozen: item.frozen,
    createdAt: item.createdAt.toISOString(),
    updatedAt: item.updatedAt.toISOString(),
  };
}

const idParamSchema = z.object({
  id: z.string().uuid(),
});

const listRatesRoute = createRoute({
  method: "get",
  path: "/api/exchange-rates",
  tags: ["Exchange Rates"],
  middleware: [requirePermission("exchange_rates", "read")] as const,
  responses: {
    200: {
      description: "List of BCV exchange rates",
      content: { "application/json": { schema: listExchangeRatesResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const lookupRateRoute = createRoute({
  method: "get",
  path: "/api/exchange-rates/lookup",
  tags: ["Exchange Rates"],
  middleware: [requirePermission("exchange_rates", "read")] as const,
  request: {
    query: lookupExchangeRateQuerySchema,
  },
  responses: {
    200: {
      description: "Effective BCV exchange rate on or before date",
      content: { "application/json": { schema: exchangeRateResponseSchema } },
    },
    400: {
      description: "Invalid date",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    422: {
      description: "Missing exchange rate",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const recordRateRoute = createRoute({
  method: "post",
  path: "/api/exchange-rates",
  tags: ["Exchange Rates"],
  middleware: [requirePermission("exchange_rates", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: recordExchangeRateRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Exchange rate recorded",
      content: { "application/json": { schema: exchangeRateResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Duplicate exchange rate for date",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updateRateRoute = createRoute({
  method: "patch",
  path: "/api/exchange-rates/{id}",
  tags: ["Exchange Rates"],
  middleware: [requirePermission("exchange_rates", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateExchangeRateRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Exchange rate updated",
      content: { "application/json": { schema: exchangeRateResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Exchange rate is frozen",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createExchangeRatesRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listRatesRoute, async (c) => {
    const repo = createDrizzleExchangeRateRepository(db);
    const result = await listExchangeRates(repo);
    if (!result.ok) {
      return c.json({ error: "INTERNAL_ERROR" }, 403);
    }
    return c.json({ items: result.value.map(toDto) }, 200);
  });

  app.openapi(lookupRateRoute, async (c) => {
    const { date } = c.req.valid("query");
    const repo = createDrizzleExchangeRateRepository(db);
    const result = await lookupEffectiveExchangeRate(repo, date);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  app.openapi(recordRateRoute, async (c) => {
    const body = c.req.valid("json");
    const repo = createDrizzleExchangeRateRepository(db);
    const result = await recordExchangeRate(repo, body);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 201);
  });

  app.openapi(updateRateRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const repo = createDrizzleExchangeRateRepository(db);
    const result = await updateExchangeRate(repo, id, body.rate);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  return app;
}
