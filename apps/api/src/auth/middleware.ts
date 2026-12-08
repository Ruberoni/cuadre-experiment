import type { CurrentUser } from "@cuadre/contracts";
import type { MiddlewareHandler } from "hono";
import type { AuthInstance } from "./auth.ts";
import { type Action, can, isRole, type Resource } from "./rbac.ts";

export type AppEnv = {
  Variables: {
    user: CurrentUser;
  };
};

export function createSessionMiddleware(auth: AuthInstance): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const path = c.req.path;
    if (path === "/api/health" || path.startsWith("/api/auth/")) {
      await next();
      return;
    }

    const session = await auth.api.getSession({
      headers: c.req.raw.headers,
    });

    if (!session || !session.user) {
      return c.json({ error: "UNAUTHORIZED" }, 401);
    }

    const rawRole = typeof session.user.role === "string" ? session.user.role : "";
    if (!isRole(rawRole)) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }

    c.set("user", {
      id: session.user.id,
      email: session.user.email,
      name: session.user.name,
      role: rawRole,
    });

    await next();
  };
}

export function requirePermission(resource: Resource, action: Action): MiddlewareHandler<AppEnv> {
  return async (c, next) => {
    const user = c.get("user");
    if (!user || !can(user.role, resource, action)) {
      return c.json({ error: "FORBIDDEN" }, 403);
    }
    await next();
  };
}
