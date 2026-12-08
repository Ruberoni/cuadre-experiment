import {
  apiErrorSchema,
  createProductRequestSchema,
  listProductsQuerySchema,
  listProductsResponseSchema,
  type ProductDto,
  productResponseSchema,
  updateProductRequestSchema,
} from "@cuadre/contracts";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import { createProduct } from "../application/create-product.ts";
import { getProduct } from "../application/get-product.ts";
import { listProducts } from "../application/list-products.ts";
import { updateProduct } from "../application/update-product.ts";
import type { Product } from "../domain/product.ts";
import { createDrizzleProductRepository } from "../infrastructure/drizzle-product-repository.ts";

function toDto(product: Product): ProductDto {
  return {
    id: product.id,
    sku: product.sku,
    name: product.name,
    unitOfMeasure: product.unitOfMeasure,
    salePriceMinor: product.salePrice.amountMinor,
    salePriceCurrency: "USD",
    ivaRate: product.ivaRate,
    createdAt: product.createdAt.toISOString(),
    updatedAt: product.updatedAt.toISOString(),
  };
}

const idParamSchema = z.object({
  id: z.string().uuid(),
});

const listProductsRoute = createRoute({
  method: "get",
  path: "/api/products",
  tags: ["Catalog"],
  middleware: [requirePermission("products", "read")] as const,
  request: {
    query: listProductsQuerySchema,
  },
  responses: {
    200: {
      description: "List of products",
      content: {
        "application/json": { schema: listProductsResponseSchema },
      },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const getProductRoute = createRoute({
  method: "get",
  path: "/api/products/{id}",
  tags: ["Catalog"],
  middleware: [requirePermission("products", "read")] as const,
  request: {
    params: idParamSchema,
  },
  responses: {
    200: {
      description: "Product detail",
      content: {
        "application/json": { schema: productResponseSchema },
      },
    },
    404: {
      description: "Product not found",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const createProductRoute = createRoute({
  method: "post",
  path: "/api/products",
  tags: ["Catalog"],
  middleware: [requirePermission("products", "write")] as const,
  request: {
    body: {
      required: true,
      content: {
        "application/json": { schema: createProductRequestSchema },
      },
    },
  },
  responses: {
    201: {
      description: "Product created",
      content: {
        "application/json": { schema: productResponseSchema },
      },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    409: {
      description: "Duplicate SKU",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updateProductRoute = createRoute({
  method: "patch",
  path: "/api/products/{id}",
  tags: ["Catalog"],
  middleware: [requirePermission("products", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: {
        "application/json": { schema: updateProductRequestSchema },
      },
    },
  },
  responses: {
    200: {
      description: "Product updated",
      content: {
        "application/json": { schema: productResponseSchema },
      },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: {
      description: "Forbidden",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    404: {
      description: "Product not found",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    409: {
      description: "Duplicate SKU",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createCatalogRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listProductsRoute, async (c) => {
    const query = c.req.valid("query");
    const repo = createDrizzleProductRepository(db);
    const result = await listProducts(repo, query.search);
    if (!result.ok) {
      return c.json({ error: "INTERNAL_ERROR" }, 403);
    }
    return c.json({ items: result.value.map(toDto) }, 200);
  });

  app.openapi(getProductRoute, async (c) => {
    const { id } = c.req.valid("param");
    const repo = createDrizzleProductRepository(db);
    const result = await getProduct(repo, id);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  app.openapi(createProductRoute, async (c) => {
    const body = c.req.valid("json");
    const repo = createDrizzleProductRepository(db);
    const result = await createProduct(repo, body);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 201);
  });

  app.openapi(updateProductRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const repo = createDrizzleProductRepository(db);
    const result = await updateProduct(repo, id, body);
    if (!result.ok) {
      const mapped = mapDomainError(result);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: toDto(result.value) }, 200);
  });

  return app;
}
