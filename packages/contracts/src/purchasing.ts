import { z } from "@hono/zod-openapi";
import { ivaRateSchema, unitOfMeasureSchema } from "./catalog.ts";
import { isoDateSchema } from "./exchange-rates.ts";

export const DOCUMENT_CURRENCIES = ["USD", "VES"] as const;
export const documentCurrencySchema = z.enum(DOCUMENT_CURRENCIES).openapi("DocumentCurrency");
export type DocumentCurrency = z.infer<typeof documentCurrencySchema>;

export const DOCUMENT_STATUSES = ["DRAFT", "ISSUED"] as const;
export const documentStatusSchema = z.enum(DOCUMENT_STATUSES).openapi("DocumentStatus");
export type DocumentStatus = z.infer<typeof documentStatusSchema>;

export const purchaseOrderLineSchema = z
  .object({
    id: z.string().uuid(),
    lineNumber: z.number().int().positive(),
    productId: z.string().uuid(),
    productSku: z.string(),
    productName: z.string(),
    unitOfMeasure: unitOfMeasureSchema,
    ivaRate: ivaRateSchema,
    quantityMilli: z.number().int().positive(),
    unitCostMinor: z.number().int().positive(),
    lineSubtotalMinor: z.number().int().nonnegative(),
  })
  .openapi("PurchaseOrderLine");

export type PurchaseOrderLineDto = z.infer<typeof purchaseOrderLineSchema>;

export const purchaseOrderSchema = z
  .object({
    id: z.string().uuid(),
    orderNumber: z.string(),
    supplierId: z.string().uuid(),
    supplierLegalName: z.string(),
    supplierRif: z.string(),
    currency: documentCurrencySchema,
    documentDate: isoDateSchema,
    status: documentStatusSchema,
    closedByGoodsReceiptId: z.string().uuid().nullable(),
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    subtotalMinor: z.number().int().nonnegative(),
    ivaTotalMinor: z.number().int().nonnegative(),
    totalMinor: z.number().int().nonnegative(),
    notes: z.string().nullable(),
    lines: z.array(purchaseOrderLineSchema),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("PurchaseOrder");

export type PurchaseOrderDto = z.infer<typeof purchaseOrderSchema>;

export const purchaseOrderLineInputSchema = z.object({
  productId: z.string().uuid(),
  quantityMilli: z.number().int().positive(),
  unitCostMinor: z.number().int().positive(),
});

export type PurchaseOrderLineInput = z.infer<typeof purchaseOrderLineInputSchema>;

export const createPurchaseOrderRequestSchema = z
  .object({
    supplierId: z.string().uuid(),
    currency: documentCurrencySchema,
    documentDate: isoDateSchema,
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(purchaseOrderLineInputSchema).min(1),
  })
  .openapi("CreatePurchaseOrderRequest");

export type CreatePurchaseOrderRequest = z.infer<typeof createPurchaseOrderRequestSchema>;

export const updatePurchaseOrderRequestSchema = z
  .object({
    supplierId: z.string().uuid().optional(),
    currency: documentCurrencySchema.optional(),
    documentDate: isoDateSchema.optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(purchaseOrderLineInputSchema).min(1).optional(),
  })
  .openapi("UpdatePurchaseOrderRequest");

export type UpdatePurchaseOrderRequest = z.infer<typeof updatePurchaseOrderRequestSchema>;

export const listPurchaseOrdersResponseSchema = z
  .object({
    items: z.array(purchaseOrderSchema),
  })
  .openapi("ListPurchaseOrdersResponse");

export type ListPurchaseOrdersResponse = z.infer<typeof listPurchaseOrdersResponseSchema>;

export const purchaseOrderResponseSchema = z
  .object({
    item: purchaseOrderSchema,
  })
  .openapi("PurchaseOrderResponse");

export type PurchaseOrderResponse = z.infer<typeof purchaseOrderResponseSchema>;

// Goods Receipts

export const goodsReceiptLineSchema = z
  .object({
    id: z.string().uuid(),
    purchaseOrderLineId: z.string().uuid(),
    lineNumber: z.number().int().positive(),
    productId: z.string().uuid(),
    productSku: z.string(),
    productName: z.string(),
    unitOfMeasure: unitOfMeasureSchema,
    ivaRate: ivaRateSchema,
    orderedQuantityMilli: z.number().int().positive(),
    receivedQuantityMilli: z.number().int().nonnegative(),
    unitCostMinor: z.number().int().positive(),
    lineSubtotalMinor: z.number().int().nonnegative(),
  })
  .openapi("GoodsReceiptLine");

export type GoodsReceiptLineDto = z.infer<typeof goodsReceiptLineSchema>;

export const goodsReceiptSchema = z
  .object({
    id: z.string().uuid(),
    receiptNumber: z.string(),
    purchaseOrderId: z.string().uuid(),
    purchaseOrderNumber: z.string(),
    supplierId: z.string().uuid(),
    supplierLegalName: z.string(),
    supplierRif: z.string(),
    currency: documentCurrencySchema,
    documentDate: isoDateSchema,
    supplierInvoiceNumber: z.string(),
    controlNumber: z.string(),
    status: documentStatusSchema,
    frozenRate: z.string().nullable(),
    frozenRateDate: isoDateSchema.nullable(),
    subtotalMinor: z.number().int().nonnegative(),
    ivaTotalMinor: z.number().int().nonnegative(),
    totalMinor: z.number().int().nonnegative(),
    outstandingBalanceMinor: z.number().int().nonnegative(),
    notes: z.string().nullable(),
    lines: z.array(goodsReceiptLineSchema),
    issuedAt: z.string().datetime().nullable(),
    createdAt: z.string().datetime(),
    updatedAt: z.string().datetime(),
  })
  .openapi("GoodsReceipt");

export type GoodsReceiptDto = z.infer<typeof goodsReceiptSchema>;

export const goodsReceiptLineInputSchema = z.object({
  purchaseOrderLineId: z.string().uuid(),
  receivedQuantityMilli: z.number().int().nonnegative(),
  unitCostMinor: z.number().int().positive(),
});

export type GoodsReceiptLineInput = z.infer<typeof goodsReceiptLineInputSchema>;

export const createGoodsReceiptRequestSchema = z
  .object({
    purchaseOrderId: z.string().uuid(),
    documentDate: isoDateSchema,
    supplierInvoiceNumber: z.string().trim().min(1).max(64),
    controlNumber: z.string().trim().min(1).max(64),
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(goodsReceiptLineInputSchema).min(1),
  })
  .openapi("CreateGoodsReceiptRequest");

export type CreateGoodsReceiptRequest = z.infer<typeof createGoodsReceiptRequestSchema>;

export const updateGoodsReceiptRequestSchema = z
  .object({
    documentDate: isoDateSchema.optional(),
    supplierInvoiceNumber: z.string().trim().min(1).max(64).optional(),
    controlNumber: z.string().trim().min(1).max(64).optional(),
    notes: z.string().trim().max(500).nullable().optional(),
    lines: z.array(goodsReceiptLineInputSchema).min(1).optional(),
  })
  .openapi("UpdateGoodsReceiptRequest");

export type UpdateGoodsReceiptRequest = z.infer<typeof updateGoodsReceiptRequestSchema>;

export const listGoodsReceiptsResponseSchema = z
  .object({
    items: z.array(goodsReceiptSchema),
  })
  .openapi("ListGoodsReceiptsResponse");

export type ListGoodsReceiptsResponse = z.infer<typeof listGoodsReceiptsResponseSchema>;

export const goodsReceiptResponseSchema = z
  .object({
    item: goodsReceiptSchema,
  })
  .openapi("GoodsReceiptResponse");

export type GoodsReceiptResponse = z.infer<typeof goodsReceiptResponseSchema>;
