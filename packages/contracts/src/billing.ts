import { z } from "@hono/zod-openapi";
import { isoDateSchema } from "./exchange-rates.ts";
import { documentCurrencySchema, documentStatusSchema } from "./purchasing.ts";

// Receipts (Cobros — customer receipts against one Invoice, with IGTF 3% on foreign currency)

export const receiptSchema = z
  .object({
    id: z.string().uuid(),
    receiptNumber: z.string(),
    invoiceId: z.string().uuid(),
    invoiceNumber: z.string(),
    invoiceCurrency: documentCurrencySchema,
    customerId: z.string().uuid(),
    customerLegalName: z.string(),
    customerRif: z.string(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    amountMinor: z.number().int().positive(),
    igtfRatePercent: z.number().int().nonnegative(),
    igtfAmountMinor: z.number().int().nonnegative(),
    totalChargedMinor: z.number().int().positive(),
    appliedToDocumentMinor: z.number().int().nonnegative().nullable(),
    status: documentStatusSchema,
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    notes: z.string().nullable(),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Receipt");

export type ReceiptDto = z.infer<typeof receiptSchema>;

export const createReceiptRequestSchema = z
  .object({
    invoiceId: z.string().uuid(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    amountMinor: z.number().int().positive(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("CreateReceiptRequest");

export type CreateReceiptRequest = z.infer<typeof createReceiptRequestSchema>;

export const updateReceiptRequestSchema = z
  .object({
    documentDate: isoDateSchema.optional(),
    currency: documentCurrencySchema.optional(),
    amountMinor: z.number().int().positive().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("UpdateReceiptRequest");

export type UpdateReceiptRequest = z.infer<typeof updateReceiptRequestSchema>;

export const listReceiptsResponseSchema = z
  .object({
    items: z.array(receiptSchema),
  })
  .openapi("ListReceiptsResponse");

export type ListReceiptsResponse = z.infer<typeof listReceiptsResponseSchema>;

export const receiptResponseSchema = z
  .object({
    item: receiptSchema,
  })
  .openapi("ReceiptResponse");

export type ReceiptResponse = z.infer<typeof receiptResponseSchema>;

// Payments (Pagos — supplier payments against one Goods Receipt, no IGTF in MVP)

export const paymentSchema = z
  .object({
    id: z.string().uuid(),
    paymentNumber: z.string(),
    goodsReceiptId: z.string().uuid(),
    goodsReceiptNumber: z.string(),
    supplierInvoiceNumber: z.string(),
    goodsReceiptCurrency: documentCurrencySchema,
    supplierId: z.string().uuid(),
    supplierLegalName: z.string(),
    supplierRif: z.string(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    amountMinor: z.number().int().positive(),
    appliedToDocumentMinor: z.number().int().nonnegative().nullable(),
    status: documentStatusSchema,
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    notes: z.string().nullable(),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("Payment");

export type PaymentDto = z.infer<typeof paymentSchema>;

export const createPaymentRequestSchema = z
  .object({
    goodsReceiptId: z.string().uuid(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    amountMinor: z.number().int().positive(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("CreatePaymentRequest");

export type CreatePaymentRequest = z.infer<typeof createPaymentRequestSchema>;

export const updatePaymentRequestSchema = z
  .object({
    documentDate: isoDateSchema.optional(),
    currency: documentCurrencySchema.optional(),
    amountMinor: z.number().int().positive().optional(),
    notes: z.string().trim().max(500).nullable().optional(),
  })
  .openapi("UpdatePaymentRequest");

export type UpdatePaymentRequest = z.infer<typeof updatePaymentRequestSchema>;

export const listPaymentsResponseSchema = z
  .object({
    items: z.array(paymentSchema),
  })
  .openapi("ListPaymentsResponse");

export type ListPaymentsResponse = z.infer<typeof listPaymentsResponseSchema>;

export const paymentResponseSchema = z
  .object({
    item: paymentSchema,
  })
  .openapi("PaymentResponse");

export type PaymentResponse = z.infer<typeof paymentResponseSchema>;

// Outstanding Balances (Por cobrar / Por pagar)

export const receivableBalanceSchema = z
  .object({
    invoiceId: z.string().uuid(),
    invoiceNumber: z.string(),
    customerId: z.string().uuid(),
    customerLegalName: z.string(),
    customerRif: z.string(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    totalMinor: z.number().int().nonnegative(),
    settledMinor: z.number().int().nonnegative(),
    outstandingBalanceMinor: z.number().int().nonnegative(),
  })
  .openapi("ReceivableBalance");

export type ReceivableBalanceDto = z.infer<typeof receivableBalanceSchema>;

export const payableBalanceSchema = z
  .object({
    goodsReceiptId: z.string().uuid(),
    receiptNumber: z.string(),
    supplierInvoiceNumber: z.string(),
    supplierId: z.string().uuid(),
    supplierLegalName: z.string(),
    supplierRif: z.string(),
    documentDate: isoDateSchema,
    currency: documentCurrencySchema,
    totalMinor: z.number().int().nonnegative(),
    settledMinor: z.number().int().nonnegative(),
    outstandingBalanceMinor: z.number().int().nonnegative(),
  })
  .openapi("PayableBalance");

export type PayableBalanceDto = z.infer<typeof payableBalanceSchema>;

export const listReceivablesResponseSchema = z
  .object({
    items: z.array(receivableBalanceSchema),
    totals: z.object({
      usdOutstandingMinor: z.number().int().nonnegative(),
      vesOutstandingMinor: z.number().int().nonnegative(),
    }),
  })
  .openapi("ListReceivablesResponse");

export type ListReceivablesResponse = z.infer<typeof listReceivablesResponseSchema>;

export const listPayablesResponseSchema = z
  .object({
    items: z.array(payableBalanceSchema),
    totals: z.object({
      usdOutstandingMinor: z.number().int().nonnegative(),
      vesOutstandingMinor: z.number().int().nonnegative(),
    }),
  })
  .openapi("ListPayablesResponse");

export type ListPayablesResponse = z.infer<typeof listPayablesResponseSchema>;
