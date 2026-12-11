import {
  apiErrorSchema,
  createGoodsReceiptRequestSchema,
  createPurchaseOrderRequestSchema,
  type GoodsReceiptDto,
  goodsReceiptResponseSchema,
  listGoodsReceiptsResponseSchema,
  listPurchaseOrdersResponseSchema,
  type PurchaseOrderDto,
  purchaseOrderResponseSchema,
  updateGoodsReceiptRequestSchema,
  updatePurchaseOrderRequestSchema,
} from "@cuadre/contracts";
import { createRateFromScaled, formatRateCanonical } from "@cuadre/shared-kernel";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import {
  createGoodsReceipt,
  createPurchaseOrder,
  deleteGoodsReceipt,
  deletePurchaseOrder,
  getGoodsReceipt,
  getPurchaseOrder,
  issueGoodsReceipt,
  issuePurchaseOrder,
  listGoodsReceipts,
  listPurchaseOrders,
  updateGoodsReceipt,
  updatePurchaseOrder,
} from "../application/use-cases.ts";
import type { GoodsReceipt, PurchaseOrder } from "../domain/purchasing.ts";

function formatNullableRate(scaled: bigint | null): string | null {
  if (scaled === null) return null;
  const parsed = createRateFromScaled(scaled);
  return parsed.ok ? formatRateCanonical(parsed.value) : null;
}

function poToDto(po: PurchaseOrder): PurchaseOrderDto {
  return {
    id: po.id,
    orderNumber: po.orderNumber,
    supplierId: po.supplierId,
    supplierLegalName: po.supplierLegalName,
    supplierRif: po.supplierRif,
    currency: po.currency,
    documentDate: po.documentDate,
    status: po.status,
    closedByGoodsReceiptId: po.closedByGoodsReceiptId,
    frozenRate: formatNullableRate(po.frozenRateScaled),
    frozenRateDate: po.frozenRateDate,
    subtotalMinor: Number(po.subtotalMinor),
    ivaTotalMinor: Number(po.ivaTotalMinor),
    totalMinor: Number(po.totalMinor),
    notes: po.notes,
    lines: po.lines.map((l) => ({
      id: l.id,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: Number(l.quantityMilli),
      unitCostMinor: Number(l.unitCostMinor),
      lineSubtotalMinor: Number(l.lineSubtotalMinor),
    })),
    issuedAt: po.issuedAt ? po.issuedAt.toISOString() : null,
    createdAt: po.createdAt.toISOString(),
    updatedAt: po.updatedAt.toISOString(),
  };
}

function grToDto(gr: GoodsReceipt): GoodsReceiptDto {
  return {
    id: gr.id,
    receiptNumber: gr.receiptNumber,
    purchaseOrderId: gr.purchaseOrderId,
    purchaseOrderNumber: gr.purchaseOrderNumber,
    supplierId: gr.supplierId,
    supplierLegalName: gr.supplierLegalName,
    supplierRif: gr.supplierRif,
    currency: gr.currency,
    documentDate: gr.documentDate,
    supplierInvoiceNumber: gr.supplierInvoiceNumber,
    controlNumber: gr.controlNumber,
    status: gr.status,
    frozenRate: formatNullableRate(gr.frozenRateScaled),
    frozenRateDate: gr.frozenRateDate,
    subtotalMinor: Number(gr.subtotalMinor),
    ivaTotalMinor: Number(gr.ivaTotalMinor),
    totalMinor: Number(gr.totalMinor),
    outstandingBalanceMinor: Number(gr.outstandingBalanceMinor),
    notes: gr.notes,
    lines: gr.lines.map((l) => ({
      id: l.id,
      purchaseOrderLineId: l.purchaseOrderLineId,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      orderedQuantityMilli: Number(l.orderedQuantityMilli),
      receivedQuantityMilli: Number(l.receivedQuantityMilli),
      unitCostMinor: Number(l.unitCostMinor),
      lineSubtotalMinor: Number(l.lineSubtotalMinor),
    })),
    issuedAt: gr.issuedAt ? gr.issuedAt.toISOString() : null,
    createdAt: gr.createdAt.toISOString(),
    updatedAt: gr.updatedAt.toISOString(),
  };
}

const idParamSchema = z.object({ id: z.string().uuid() });
const deletedResponseSchema = z.object({ deleted: z.literal(true) });

// Purchase Order Routes
const listPosRoute = createRoute({
  method: "get",
  path: "/api/purchase-orders",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "read")] as const,
  responses: {
    200: {
      description: "List of purchase orders",
      content: { "application/json": { schema: listPurchaseOrdersResponseSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getPoRoute = createRoute({
  method: "get",
  path: "/api/purchase-orders/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Purchase order detail",
      content: { "application/json": { schema: purchaseOrderResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createPoRoute = createRoute({
  method: "post",
  path: "/api/purchase-orders",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createPurchaseOrderRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Purchase order created",
      content: { "application/json": { schema: purchaseOrderResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Domain error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updatePoRoute = createRoute({
  method: "patch",
  path: "/api/purchase-orders/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updatePurchaseOrderRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Purchase order updated",
      content: { "application/json": { schema: purchaseOrderResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    422: {
      description: "Domain error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const deletePoRoute = createRoute({
  method: "delete",
  path: "/api/purchase-orders/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Purchase order deleted",
      content: { "application/json": { schema: deletedResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const issuePoRoute = createRoute({
  method: "post",
  path: "/api/purchase-orders/{id}/issue",
  tags: ["Purchasing"],
  middleware: [requirePermission("purchase_orders", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Purchase order issued",
      content: { "application/json": { schema: purchaseOrderResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    422: {
      description: "Missing exchange rate",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

// Goods Receipt Routes
const listGrsRoute = createRoute({
  method: "get",
  path: "/api/goods-receipts",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "read")] as const,
  responses: {
    200: {
      description: "List of goods receipts",
      content: { "application/json": { schema: listGoodsReceiptsResponseSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getGrRoute = createRoute({
  method: "get",
  path: "/api/goods-receipts/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Goods receipt detail",
      content: { "application/json": { schema: goodsReceiptResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createGrRoute = createRoute({
  method: "post",
  path: "/api/goods-receipts",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createGoodsReceiptRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Goods receipt created",
      content: { "application/json": { schema: goodsReceiptResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const updateGrRoute = createRoute({
  method: "patch",
  path: "/api/goods-receipts/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateGoodsReceiptRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Goods receipt updated",
      content: { "application/json": { schema: goodsReceiptResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const deleteGrRoute = createRoute({
  method: "delete",
  path: "/api/goods-receipts/{id}",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Goods receipt deleted",
      content: { "application/json": { schema: deletedResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const issueGrRoute = createRoute({
  method: "post",
  path: "/api/goods-receipts/{id}/issue",
  tags: ["Purchasing"],
  middleware: [requirePermission("goods_receipts", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Goods receipt issued",
      content: { "application/json": { schema: goodsReceiptResponseSchema } },
    },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Missing exchange rate",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createPurchasingRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listPosRoute, async (c) => {
    const res = await listPurchaseOrders(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(poToDto) }, 200);
  });

  app.openapi(getPoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getPurchaseOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: poToDto(res.value) }, 200);
  });

  app.openapi(createPoRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createPurchaseOrder(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: poToDto(res.value) }, 201);
  });

  app.openapi(updatePoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updatePurchaseOrder(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: poToDto(res.value) }, 200);
  });

  app.openapi(deletePoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deletePurchaseOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issuePoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issuePurchaseOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: poToDto(res.value) }, 200);
  });

  app.openapi(listGrsRoute, async (c) => {
    const res = await listGoodsReceipts(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(grToDto) }, 200);
  });

  app.openapi(getGrRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getGoodsReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: grToDto(res.value) }, 200);
  });

  app.openapi(createGrRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createGoodsReceipt(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: grToDto(res.value) }, 201);
  });

  app.openapi(updateGrRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updateGoodsReceipt(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: grToDto(res.value) }, 200);
  });

  app.openapi(deleteGrRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deleteGoodsReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issueGrRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issueGoodsReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: grToDto(res.value) }, 200);
  });

  return app;
}
