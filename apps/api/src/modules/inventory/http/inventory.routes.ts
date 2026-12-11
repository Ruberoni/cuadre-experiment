import {
  apiErrorSchema,
  kardexResponseSchema,
  listStockBalancesResponseSchema,
  type StockBalanceDto,
  type StockMovementDto,
} from "@cuadre/contracts";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import { getProductById } from "../../catalog/index.ts";
import type { StockBalance, StockMovement } from "../application/inventory-repository.ts";
import { getProductKardex, listAllStockBalances } from "../application/use-cases.ts";
import { createDrizzleInventoryRepository } from "../infrastructure/drizzle-inventory-repository.ts";

function balanceToDto(balance: StockBalance): StockBalanceDto {
  return {
    productId: balance.productId,
    onHandMilli: Number(balance.onHandMilli),
    totalValueUsdMinor: Number(balance.totalValueUsdMinor),
    averageCostUsdMinor: Number(balance.averageCostUsdMinor),
    updatedAt: balance.updatedAt.toISOString(),
  };
}

function movementToDto(movement: StockMovement): StockMovementDto {
  return {
    id: movement.id,
    productId: movement.productId,
    movementDate: movement.movementDate,
    direction: movement.direction,
    quantityMilli: Number(movement.quantityMilli),
    unitCostUsdMinor: Number(movement.unitCostUsdMinor),
    totalCostUsdMinor: Number(movement.totalCostUsdMinor),
    balanceQuantityMilli: Number(movement.balanceQuantityMilli),
    balanceValueUsdMinor: Number(movement.balanceValueUsdMinor),
    balanceAverageCostUsdMinor: Number(movement.balanceAverageCostUsdMinor),
    sourceType: movement.sourceType,
    sourceId: movement.sourceId,
    sourceReference: movement.sourceReference,
    createdAt: movement.createdAt.toISOString(),
  };
}

const productIdParamSchema = z.object({
  productId: z.string().uuid(),
});

const listBalancesRoute = createRoute({
  method: "get",
  path: "/api/inventory/balances",
  tags: ["Inventory"],
  middleware: [requirePermission("on_hand", "read")] as const,
  responses: {
    200: {
      description: "On-hand stock balances for all stocked products",
      content: { "application/json": { schema: listStockBalancesResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getKardexRoute = createRoute({
  method: "get",
  path: "/api/inventory/kardex/{productId}",
  tags: ["Inventory"],
  middleware: [requirePermission("kardex", "read")] as const,
  request: {
    params: productIdParamSchema,
  },
  responses: {
    200: {
      description: "Stock ledger (Kardex) for a product",
      content: { "application/json": { schema: kardexResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: {
      description: "Product not found",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createInventoryRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listBalancesRoute, async (c) => {
    const repo = createDrizzleInventoryRepository(db);
    const result = await listAllStockBalances(repo);
    if (!result.ok) {
      return c.json({ error: "INTERNAL_ERROR" }, 403);
    }
    return c.json({ items: result.value.map(balanceToDto) }, 200);
  });

  app.openapi(getKardexRoute, async (c) => {
    const { productId } = c.req.valid("param");
    const productRes = await getProductById(db, productId);
    if (!productRes.ok) {
      const mapped = mapDomainError(productRes);
      return c.json(mapped.body, mapped.status);
    }

    const repo = createDrizzleInventoryRepository(db);
    const result = await getProductKardex(repo, productId);
    if (!result.ok) {
      return c.json({ error: "INTERNAL_ERROR" }, 403);
    }

    return c.json(
      {
        balance: balanceToDto(result.value.balance),
        movements: result.value.movements.map(movementToDto),
      },
      200,
    );
  });

  return app;
}
