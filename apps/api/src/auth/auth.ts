import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import type { Database } from "../db/client.ts";
import { authSchema } from "./auth.table.ts";

export function createAuth(db: Database) {
  const baseURL = process.env.BETTER_AUTH_URL ?? "http://localhost:3000";
  const webOrigin = process.env.WEB_ORIGIN ?? "http://localhost:5173";
  const secret =
    process.env.BETTER_AUTH_SECRET ?? "cuadre-local-dev-secret-change-in-production-32chars";

  return betterAuth({
    secret,
    baseURL,
    basePath: "/api/auth",
    trustedOrigins: [webOrigin],
    database: drizzleAdapter(db, {
      provider: "pg",
      schema: authSchema,
    }),
    emailAndPassword: {
      enabled: true,
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: true,
          defaultValue: "sales",
          input: false,
        },
      },
    },
  });
}

export type AuthInstance = ReturnType<typeof createAuth>;
