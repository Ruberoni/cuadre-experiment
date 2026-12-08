import { z } from "@hono/zod-openapi";

export const validationIssueSchema = z
  .object({
    field: z.string(),
    code: z.string(),
  })
  .openapi("ValidationIssue");

export const apiErrorSchema = z
  .object({
    error: z.string(),
    issues: z.array(validationIssueSchema).optional(),
  })
  .openapi("ApiError");

export type ApiError = z.infer<typeof apiErrorSchema>;
