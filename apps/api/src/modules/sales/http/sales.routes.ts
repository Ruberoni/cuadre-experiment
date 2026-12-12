import {
  apiErrorSchema,
  createInvoiceRequestSchema,
  createSalesOrderRequestSchema,
  type InvoiceDto,
  invoiceResponseSchema,
  listInvoicesResponseSchema,
  listSalesOrdersResponseSchema,
  type SalesOrderDto,
  salesOrderResponseSchema,
  updateInvoiceRequestSchema,
  updateSalesOrderRequestSchema,
} from "@cuadre/contracts";
import { createRateFromScaled, formatRateCanonical } from "@cuadre/shared-kernel";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import {
  createInvoice,
  createSalesOrder,
  deleteInvoice,
  deleteSalesOrder,
  getInvoice,
  getSalesOrder,
  issueInvoice,
  issueSalesOrder,
  listInvoices,
  listSalesOrders,
  updateInvoice,
  updateSalesOrder,
} from "../application/use-cases.ts";
import type { Invoice, SalesOrder } from "../domain/sales.ts";

function formatNullableRate(scaled: bigint | null): string | null {
  if (scaled === null) return null;
  const res = createRateFromScaled(scaled);
  return res.ok ? formatRateCanonical(res.value) : null;
}

function soToDto(so: SalesOrder): SalesOrderDto {
  return {
    id: so.id,
    orderNumber: so.orderNumber,
    customerId: so.customerId,
    customerLegalName: so.customerLegalName,
    customerRif: so.customerRif,
    currency: so.currency,
    documentDate: so.documentDate,
    status: so.status,
    invoicedByInvoiceId: so.invoicedByInvoiceId,
    frozenRate: formatNullableRate(so.frozenRateScaled),
    frozenRateDate: so.frozenRateDate,
    subtotalUsdMinor: Number(so.subtotalUsdMinor),
    baseGeneralUsdMinor: Number(so.baseGeneralUsdMinor),
    ivaGeneralUsdMinor: Number(so.ivaGeneralUsdMinor),
    baseReducedUsdMinor: Number(so.baseReducedUsdMinor),
    ivaReducedUsdMinor: Number(so.ivaReducedUsdMinor),
    baseExemptUsdMinor: Number(so.baseExemptUsdMinor),
    ivaTotalUsdMinor: Number(so.ivaTotalUsdMinor),
    totalUsdMinor: Number(so.totalUsdMinor),
    notes: so.notes,
    lines: so.lines.map((l) => ({
      id: l.id,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: Number(l.quantityMilli),
      unitPriceUsdMinor: Number(l.unitPriceUsdMinor),
      lineSubtotalUsdMinor: Number(l.lineSubtotalUsdMinor),
    })),
    issuedAt: so.issuedAt ? so.issuedAt.toISOString() : null,
    createdAt: so.createdAt.toISOString(),
    updatedAt: so.updatedAt.toISOString(),
  };
}

function invoiceToDto(inv: Invoice): InvoiceDto {
  return {
    id: inv.id,
    invoiceNumber: inv.invoiceNumber,
    salesOrderId: inv.salesOrderId,
    salesOrderNumber: inv.salesOrderNumber,
    customerId: inv.customerId,
    customerLegalName: inv.customerLegalName,
    customerRif: inv.customerRif,
    customerAddress: inv.customerAddress,
    companyLegalName: inv.companyLegalName,
    companyRif: inv.companyRif,
    companyAddress: inv.companyAddress,
    currency: inv.currency,
    documentDate: inv.documentDate,
    status: inv.status,
    frozenRate: formatNullableRate(inv.frozenRateScaled),
    frozenRateDate: inv.frozenRateDate,
    subtotalMinor: Number(inv.subtotalMinor),
    baseGeneralMinor: Number(inv.baseGeneralMinor),
    ivaGeneralMinor: Number(inv.ivaGeneralMinor),
    baseReducedMinor: Number(inv.baseReducedMinor),
    ivaReducedMinor: Number(inv.ivaReducedMinor),
    baseExemptMinor: Number(inv.baseExemptMinor),
    ivaTotalMinor: Number(inv.ivaTotalMinor),
    totalMinor: Number(inv.totalMinor),
    vesEquivalentSubtotalMinor:
      inv.vesEquivalentSubtotalMinor !== null ? Number(inv.vesEquivalentSubtotalMinor) : null,
    vesEquivalentIvaTotalMinor:
      inv.vesEquivalentIvaTotalMinor !== null ? Number(inv.vesEquivalentIvaTotalMinor) : null,
    vesEquivalentTotalMinor:
      inv.vesEquivalentTotalMinor !== null ? Number(inv.vesEquivalentTotalMinor) : null,
    outstandingBalanceMinor: Number(inv.outstandingBalanceMinor),
    notes: inv.notes,
    lines: inv.lines.map((l) => ({
      id: l.id,
      salesOrderLineId: l.salesOrderLineId,
      lineNumber: l.lineNumber,
      productId: l.productId,
      productSku: l.productSku,
      productName: l.productName,
      unitOfMeasure: l.unitOfMeasure,
      ivaRate: l.ivaRate,
      quantityMilli: Number(l.quantityMilli),
      unitPriceUsdMinor: Number(l.unitPriceUsdMinor),
      unitPriceMinor: Number(l.unitPriceMinor),
      lineSubtotalMinor: Number(l.lineSubtotalMinor),
    })),
    issuedAt: inv.issuedAt ? inv.issuedAt.toISOString() : null,
    createdAt: inv.createdAt.toISOString(),
    updatedAt: inv.updatedAt.toISOString(),
  };
}

const idParamSchema = z.object({ id: z.string().uuid() });
const deletedResponseSchema = z.object({ deleted: z.literal(true) });

// Sales Order routes

const listSoRoute = createRoute({
  method: "get",
  path: "/api/sales-orders",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "read")] as const,
  responses: {
    200: {
      description: "List sales orders",
      content: { "application/json": { schema: listSalesOrdersResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getSoRoute = createRoute({
  method: "get",
  path: "/api/sales-orders/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Sales order details",
      content: { "application/json": { schema: salesOrderResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createSoRoute = createRoute({
  method: "post",
  path: "/api/sales-orders",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createSalesOrderRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Draft sales order created",
      content: { "application/json": { schema: salesOrderResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Domain rule error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updateSoRoute = createRoute({
  method: "patch",
  path: "/api/sales-orders/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateSalesOrderRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Draft sales order updated",
      content: { "application/json": { schema: salesOrderResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Domain rule error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const deleteSoRoute = createRoute({
  method: "delete",
  path: "/api/sales-orders/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Draft sales order deleted",
      content: { "application/json": { schema: deletedResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const issueSoRoute = createRoute({
  method: "post",
  path: "/api/sales-orders/{id}/issue",
  tags: ["Sales"],
  middleware: [requirePermission("sales_orders", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Sales order issued",
      content: { "application/json": { schema: salesOrderResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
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

// Invoice routes

const listInvRoute = createRoute({
  method: "get",
  path: "/api/invoices",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "read")] as const,
  responses: {
    200: {
      description: "List invoices",
      content: { "application/json": { schema: listInvoicesResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getInvRoute = createRoute({
  method: "get",
  path: "/api/invoices/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Invoice details",
      content: { "application/json": { schema: invoiceResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createInvRoute = createRoute({
  method: "post",
  path: "/api/invoices",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createInvoiceRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Draft invoice created",
      content: { "application/json": { schema: invoiceResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const updateInvRoute = createRoute({
  method: "patch",
  path: "/api/invoices/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateInvoiceRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Draft invoice updated",
      content: { "application/json": { schema: invoiceResponseSchema } },
    },
    400: {
      description: "Validation error",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const deleteInvRoute = createRoute({
  method: "delete",
  path: "/api/invoices/{id}",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Draft invoice deleted",
      content: { "application/json": { schema: deletedResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: {
      description: "Already issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const issueInvRoute = createRoute({
  method: "post",
  path: "/api/invoices/{id}/issue",
  tags: ["Sales"],
  middleware: [requirePermission("invoices", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Invoice issued",
      content: { "application/json": { schema: invoiceResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Missing exchange rate or insufficient stock",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

export function createSalesRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listSoRoute, async (c) => {
    const res = await listSalesOrders(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(soToDto) }, 200);
  });

  app.openapi(getSoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getSalesOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: soToDto(res.value) }, 200);
  });

  app.openapi(createSoRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createSalesOrder(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: soToDto(res.value) }, 201);
  });

  app.openapi(updateSoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updateSalesOrder(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: soToDto(res.value) }, 200);
  });

  app.openapi(deleteSoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deleteSalesOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issueSoRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issueSalesOrder(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: soToDto(res.value) }, 200);
  });

  app.openapi(listInvRoute, async (c) => {
    const res = await listInvoices(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(invoiceToDto) }, 200);
  });

  app.openapi(getInvRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getInvoice(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: invoiceToDto(res.value) }, 200);
  });

  app.openapi(createInvRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createInvoice(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: invoiceToDto(res.value) }, 201);
  });

  app.openapi(updateInvRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updateInvoice(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: invoiceToDto(res.value) }, 200);
  });

  app.openapi(deleteInvRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deleteInvoice(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issueInvRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issueInvoice(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: invoiceToDto(res.value) }, 200);
  });

  return app;
}
