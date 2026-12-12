import { z } from "@hono/zod-openapi";
import { ivaRateSchema, unitOfMeasureSchema } from "./catalog.ts";
import { isoDateSchema } from "./exchange-rates.ts";
import { documentCurrencySchema, documentStatusSchema } from "./purchasing.ts";

// Sales Orders (always priced in USD per ADR-005)

export const salesOrderLineSchema = z
  .object({
    id: z.string().uuid(),
    lineNumber: z.number().int().positive(),
    productId: z.string().uuid(),
    productSku: z.string(),
    productName: z.string(),
    unitOfMeasure: unitOfMeasureSchema,
    ivaRate: ivaRateSchema,
    quantityMilli: z.number().int().positive(),
    unitPriceUsdMinor: z.number().int().positive(),
    lineSubtotalUsdMinor: z.number().int().nonnegative(),
  })
  .openapi("SalesOrderLine");

export type SalesOrderLineDto = z.infer<typeof salesOrderLineSchema>;

export const salesOrderSchema = z
  .object({
    id: z.string().uuid(),
    orderNumber: z.string(),
    customerId: z.string().uuid(),
    customerLegalName: z.string(),
    customerRif: z.string(),
    currency: z.literal("USD"),
    documentDate: isoDateSchema,
    status: documentStatusSchema,
    invoicedByInvoiceId: z.string().uuid().nullable(),
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    subtotalUsdMinor: z.number().int().nonnegative(),
    baseGeneralUsdMinor: z.number().int().nonnegative(),
    ivaGeneralUsdMinor: z.number().int().nonnegative(),
    baseReducedUsdMinor: z.number().int().nonnegative(),
    ivaReducedUsdMinor: z.number().int().nonnegative(),
    baseExemptUsdMinor: z.number().int().nonnegative(),
    ivaTotalUsdMinor: z.number().int().nonnegative(),
    totalUsdMinor: z.number().int().nonnegative(),
    notes: z.string().nullable(),
    lines: z.array(salesOrderLineSchema),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("SalesOrder");

export type SalesOrderDto = z.infer<typeof salesOrderSchema>;

export const salesOrderLineInputSchema = z.object({
  productId: z.string().uuid(),
  quantityMilli: z.number().int().positive(),
  unitPriceUsdMinor: z.number().int().positive().optional(),
});

export type SalesOrderLineInput = z.infer<typeof salesOrderLineInputSchema>;

export const createSalesOrderRequestSchema = z
  .object({
    customerId: z.string().uuid(),
    documentDate: isoDateSchema,
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(salesOrderLineInputSchema).min(1),
  })
  .openapi("CreateSalesOrderRequest");

export type CreateSalesOrderRequest = z.infer<typeof createSalesOrderRequestSchema>;

export const updateSalesOrderRequestSchema = z
  .object({
    customerId: z.string().uuid().optional(),
    documentDate: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(salesOrderLineInputSchema).min(1).optional(),
  })
  .openapi("UpdateSalesOrderRequest");

export type UpdateSalesOrderRequest = z.infer<typeof updateSalesOrderRequestSchema>;

export const listSalesOrdersResponseSchema = z
  .object({
    items: z.array(salesOrderSchema),
  })
  .openapi("ListSalesOrdersResponse");

export type ListSalesOrdersResponse = z.infer<typeof listSalesOrdersResponseSchema>;

export const salesOrderResponseSchema = z
  .object({
    item: salesOrderSchema,
  })
  .openapi("SalesOrderResponse");

export type SalesOrderResponse = z.infer<typeof salesOrderResponseSchema>;

// Invoices (1:1 with Issued Sales Order; USD or VES; gapless 8-digit number on issue)

export const invoiceLineSchema = z
  .object({
    id: z.string().uuid(),
    salesOrderLineId: z.string().uuid(),
    lineNumber: z.number().int().positive(),
    productId: z.string().uuid(),
    productSku: z.string(),
    productName: z.string(),
    unitOfMeasure: unitOfMeasureSchema,
    ivaRate: ivaRateSchema,
    quantityMilli: z.number().int().positive(),
    unitPriceUsdMinor: z.number().int().positive(),
    unitPriceMinor: z.number().int().nonnegative(),
    lineSubtotalMinor: z.number().int().nonnegative(),
  })
  .openapi("InvoiceLine");

export type InvoiceLineDto = z.infer<typeof invoiceLineSchema>;

export const invoiceSchema = z
  .object({
    id: z.string().uuid(),
    invoiceNumber: z.string().nullable(),
    salesOrderId: z.string().uuid(),
    salesOrderNumber: z.string(),
    customerId: z.string().uuid(),
    customerLegalName: z.string(),
    customerRif: z.string(),
    customerAddress: z.string().nullable(),
    companyLegalName: z.string(),
    companyRif: z.string(),
    companyAddress: z.string(),
    currency: documentCurrencySchema,
    documentDate: isoDateSchema,
    status: documentStatusSchema,
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    subtotalMinor: z.number().int().nonnegative(),
    baseGeneralMinor: z.number().int().nonnegative(),
    ivaGeneralMinor: z.number().int().nonnegative(),
    baseReducedMinor: z.number().int().nonnegative(),
    ivaReducedMinor: z.number().int().nonnegative(),
    baseExemptMinor: z.number().int().nonnegative(),
    ivaTotalMinor: z.number().int().nonnegative(),
    totalMinor: z.number().int().nonnegative(),
    vesEquivalentSubtotalMinor: z.number().int().nonnegative().nullable(),
    vesEquivalentIvaTotalMinor: z.number().int().nonnegative().nullable(),
    vesEquivalentTotalMinor: z.number().int().nonnegative().nullable(),
    outstandingBalanceMinor: z.number().int().nonnegative(),
    notes: z.string().nullable(),
    lines: z.array(invoiceLineSchema),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Invoice");

export type InvoiceDto = z.infer<typeof invoiceSchema>;

export const createInvoiceRequestSchema = z
  .object({
    salesOrderId: z.string().uuid(),
    currency: documentCurrencySchema,
    documentDate: isoDateSchema,
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("CreateInvoiceRequest");

export type CreateInvoiceRequest = z.infer<typeof createInvoiceRequestSchema>;

export const updateInvoiceRequestSchema = z
  .object({
    currency: documentCurrencySchema.optional(),
    documentDate: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("UpdateInvoiceRequest");

export type UpdateInvoiceRequest = z.infer<typeof updateInvoiceRequestSchema>;

export const listInvoicesResponseSchema = z
  .object({
    items: z.array(invoiceSchema),
  })
  .openapi("ListInvoicesResponse");

export type ListInvoicesResponse = z.infer<typeof listInvoicesResponseSchema>;

export const invoiceResponseSchema = z
  .object({
    item: invoiceSchema,
  })
  .openapi("InvoiceResponse");

export type InvoiceResponse = z.infer<typeof invoiceResponseSchema>;
