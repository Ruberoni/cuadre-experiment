import { z } from "@hono/zod-openapi";

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export const isoDateSchema = z.string().regex(ISO_DATE_RE, "INVALID_DATE");

export const exchangeRateSchema = z
  .object({
    id: z.string().uuid(),
    effectiveDate: isoDateSchema,
    rate: z.string(),
    frozen: z.boolean(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("ExchangeRate");

export type ExchangeRateDto = z.infer<typeof exchangeRateSchema>;

export const recordExchangeRateRequestSchema = z
  .object({
    effectiveDate: isoDateSchema,
    rate: z.string().trim().min(1),
  })
  .openapi("RecordExchangeRateRequest");

export type RecordExchangeRateRequest = z.infer<typeof recordExchangeRateRequestSchema>;

export const updateExchangeRateRequestSchema = z
  .object({
    rate: z.string().trim().min(1),
  })
  .openapi("UpdateExchangeRateRequest");

export type UpdateExchangeRateRequest = z.infer<typeof updateExchangeRateRequestSchema>;

export const lookupExchangeRateQuerySchema = z.object({
  date: isoDateSchema,
});

export const listExchangeRatesResponseSchema = z
  .object({
    items: z.array(exchangeRateSchema),
  })
  .openapi("ListExchangeRatesResponse");

export type ListExchangeRatesResponse = z.infer<typeof listExchangeRatesResponseSchema>;

export const exchangeRateResponseSchema = z
  .object({
    item: exchangeRateSchema,
  })
  .openapi("ExchangeRateResponse");

export type ExchangeRateResponse = z.infer<typeof exchangeRateResponseSchema>;
