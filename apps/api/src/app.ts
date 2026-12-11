import { apiErrorSchema, currentUserSchema } from "@cuadre/contracts";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { cors } from "hono/cors";
import { type AuthInstance, createAuth } from "./auth/auth.ts";
import { type AppEnv, createSessionMiddleware } from "./auth/middleware.ts";
import type { Database } from "./db/client.ts";
import { createBillingRoutes } from "./modules/billing/index.ts";
import { createCatalogRoutes } from "./modules/catalog/index.ts";
import { createExchangeRatesRoutes } from "./modules/exchange-rates/index.ts";
import { createInventoryRoutes } from "./modules/inventory/index.ts";
import { createPartnersRoutes } from "./modules/partners/index.ts";
import { createPurchasingRoutes } from "./modules/purchasing/index.ts";
import { createSalesRoutes } from "./modules/sales/index.ts";

const healthRoute = createRoute({
  method: "get",
  path: "/api/health",
  tags: ["System"],
  responses: {
    200: {
      description: "Service health",
      content: {
        "application/json": {
          schema: z.object({ status: z.literal("ok") }),
        },
      },
    },
  },
});

const meRoute = createRoute({
  method: "get",
  path: "/api/me",
  tags: ["Auth"],
  responses: {
    200: {
      description: "Authenticated user",
      content: {
        "application/json": {
          schema: z.object({ user: currentUserSchema }),
        },
      },
    },
    401: {
      description: "Unauthorized",
      content: {
        "application/json": { schema: apiErrorSchema },
      },
    },
  },
});

export function createApp(db: Database, authInstance?: AuthInstance): OpenAPIHono<AppEnv> {
  const auth = authInstance ?? createAuth(db);
  const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";

  const app = new OpenAPIHono<AppEnv>();

  app.use(
    "/api/*",
    cors({
      origin: webOrigin,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      credentials: true,
    }),
  );

  // Public sign-up is disabled; users come from the seed (docs/GLOSSARY.md)
  app.all("/api/auth/sign-up/*", (c) => c.json({ error: "FORBIDDEN" }, 403));

  // Better Auth handler
  app.on(["GET", "POST"], "/api/auth/*", (c) => auth.handler(c.req.raw));

  // Session gate for all /api/* routes except /api/health and /api/auth/*
  app.use("/api/*", createSessionMiddleware(auth));

  app.openapi(healthRoute, (c) => c.json({ status: "ok" as const }, 200));

  app.openapi(meRoute, (c) => {
    const user = c.get("user");
    return c.json({ user }, 200);
  });

  app.route("/", createCatalogRoutes(db));
  app.route("/", createExchangeRatesRoutes(db));
  app.route("/", createPartnersRoutes(db));
  app.route("/", createInventoryRoutes(db));
  app.route("/", createPurchasingRoutes(db));
  app.route("/", createSalesRoutes(db));
  app.route("/", createBillingRoutes(db));

  app.doc("/api/openapi.json", {
    openapi: "3.1.0",
    info: {
      title: "Cuadre API",
      version: "0.1.0",
    },
  });

  return app;
}
