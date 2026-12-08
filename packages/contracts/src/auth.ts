import { z } from "@hono/zod-openapi";

export const ROLES = ["admin", "sales", "purchasing", "warehouse"] as const;

export const roleSchema = z.enum(ROLES).openapi("Role");

export type Role = z.infer<typeof roleSchema>;

export const currentUserSchema = z
  .object({
    id: z.string(),
    email: z.string().email(),
    name: z.string(),
    role: roleSchema,
  })
  .openapi("CurrentUser");

export type CurrentUser = z.infer<typeof currentUserSchema>;
