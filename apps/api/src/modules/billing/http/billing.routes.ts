import {
  apiErrorSchema,
  createPaymentRequestSchema,
  createReceiptRequestSchema,
  listPayablesResponseSchema,
  listPaymentsResponseSchema,
  listReceiptsResponseSchema,
  listReceivablesResponseSchema,
  type PaymentDto,
  paymentResponseSchema,
  type ReceiptDto,
  receiptResponseSchema,
  updatePaymentRequestSchema,
  updateReceiptRequestSchema,
} from "@cuadre/contracts";
import { createRateFromScaled, formatRateCanonical } from "@cuadre/shared-kernel";
import { createRoute, OpenAPIHono, z } from "@hono/zod-openapi";
import { type AppEnv, requirePermission } from "../../../auth/middleware.ts";
import type { Database } from "../../../db/client.ts";
import { mapDomainError } from "../../../http/error-mapper.ts";
import {
  createPayment,
  createReceipt,
  deletePayment,
  deleteReceipt,
  getPayment,
  getReceipt,
  issuePayment,
  issueReceipt,
  listPayableBalances,
  listPayments,
  listReceipts,
  listReceivableBalances,
  updatePayment,
  updateReceipt,
} from "../application/use-cases.ts";
import type { Payment, Receipt } from "../domain/billing.ts";

function formatNullableRate(scaled: bigint | null): string | null {
  if (scaled === null) return null;
  const res = createRateFromScaled(scaled);
  return res.ok ? formatRateCanonical(res.value) : null;
}

function receiptToDto(r: Receipt): ReceiptDto {
  return {
    id: r.id,
    receiptNumber: r.receiptNumber,
    invoiceId: r.invoiceId,
    invoiceNumber: r.invoiceNumber,
    invoiceCurrency: r.invoiceCurrency,
    customerId: r.customerId,
    customerLegalName: r.customerLegalName,
    customerRif: r.customerRif,
    documentDate: r.documentDate,
    currency: r.currency,
    amountMinor: Number(r.amountMinor),
    igtfRatePercent: r.igtfRatePercent,
    igtfAmountMinor: Number(r.igtfAmountMinor),
    totalChargedMinor: Number(r.totalChargedMinor),
    appliedToDocumentMinor:
      r.appliedToDocumentMinor !== null ? Number(r.appliedToDocumentMinor) : null,
    status: r.status,
    frozenRate: formatNullableRate(r.frozenRateScaled),
    frozenRateDate: r.frozenRateDate,
    notes: r.notes,
    issuedAt: r.issuedAt ? r.issuedAt.toISOString() : null,
    createdAt: r.createdAt.toISOString(),
    updatedAt: r.updatedAt.toISOString(),
  };
}

function paymentToDto(p: Payment): PaymentDto {
  return {
    id: p.id,
    paymentNumber: p.paymentNumber,
    goodsReceiptId: p.goodsReceiptId,
    goodsReceiptNumber: p.goodsReceiptNumber,
    supplierInvoiceNumber: p.supplierInvoiceNumber,
    goodsReceiptCurrency: p.goodsReceiptCurrency,
    supplierId: p.supplierId,
    supplierLegalName: p.supplierLegalName,
    supplierRif: p.supplierRif,
    documentDate: p.documentDate,
    currency: p.currency,
    amountMinor: Number(p.amountMinor),
    appliedToDocumentMinor:
      p.appliedToDocumentMinor !== null ? Number(p.appliedToDocumentMinor) : null,
    status: p.status,
    frozenRate: formatNullableRate(p.frozenRateScaled),
    frozenRateDate: p.frozenRateDate,
    notes: p.notes,
    issuedAt: p.issuedAt ? p.issuedAt.toISOString() : null,
    createdAt: p.createdAt.toISOString(),
    updatedAt: p.updatedAt.toISOString(),
  };
}

const idParamSchema = z.object({ id: z.string().uuid() });
const deletedResponseSchema = z.object({ deleted: z.literal(true) });
const balancesQuerySchema = z.object({
  onlyOpen: z.enum(["true", "false"]).optional(),
});

// Receipt routes

const listReceiptsRoute = createRoute({
  method: "get",
  path: "/api/receipts",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "read")] as const,
  responses: {
    200: {
      description: "List customer receipts",
      content: { "application/json": { schema: listReceiptsResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getReceiptRoute = createRoute({
  method: "get",
  path: "/api/receipts/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Receipt details",
      content: { "application/json": { schema: receiptResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createReceiptRoute = createRoute({
  method: "post",
  path: "/api/receipts",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createReceiptRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Draft receipt created",
      content: { "application/json": { schema: receiptResponseSchema } },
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
    404: {
      description: "Invoice not found",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    409: {
      description: "Invoice not issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updateReceiptRoute = createRoute({
  method: "patch",
  path: "/api/receipts/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updateReceiptRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Draft receipt updated",
      content: { "application/json": { schema: receiptResponseSchema } },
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

const deleteReceiptRoute = createRoute({
  method: "delete",
  path: "/api/receipts/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Draft receipt deleted",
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

const issueReceiptRoute = createRoute({
  method: "post",
  path: "/api/receipts/{id}/issue",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Receipt issued and balance settled",
      content: { "application/json": { schema: receiptResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Missing exchange rate or overpayment",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

// Payment routes

const listPaymentsRoute = createRoute({
  method: "get",
  path: "/api/payments",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "read")] as const,
  responses: {
    200: {
      description: "List supplier payments",
      content: { "application/json": { schema: listPaymentsResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const getPaymentRoute = createRoute({
  method: "get",
  path: "/api/payments/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "read")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Payment details",
      content: { "application/json": { schema: paymentResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const createPaymentRoute = createRoute({
  method: "post",
  path: "/api/payments",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "write")] as const,
  request: {
    body: {
      required: true,
      content: { "application/json": { schema: createPaymentRequestSchema } },
    },
  },
  responses: {
    201: {
      description: "Draft payment created",
      content: { "application/json": { schema: paymentResponseSchema } },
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
    404: {
      description: "Goods receipt not found",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    409: {
      description: "Goods receipt not issued",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

const updatePaymentRoute = createRoute({
  method: "patch",
  path: "/api/payments/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "write")] as const,
  request: {
    params: idParamSchema,
    body: {
      required: true,
      content: { "application/json": { schema: updatePaymentRequestSchema } },
    },
  },
  responses: {
    200: {
      description: "Draft payment updated",
      content: { "application/json": { schema: paymentResponseSchema } },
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

const deletePaymentRoute = createRoute({
  method: "delete",
  path: "/api/payments/{id}",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Draft payment deleted",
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

const issuePaymentRoute = createRoute({
  method: "post",
  path: "/api/payments/{id}/issue",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "write")] as const,
  request: { params: idParamSchema },
  responses: {
    200: {
      description: "Payment issued and balance settled",
      content: { "application/json": { schema: paymentResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
    404: { description: "Not found", content: { "application/json": { schema: apiErrorSchema } } },
    409: { description: "Conflict", content: { "application/json": { schema: apiErrorSchema } } },
    422: {
      description: "Missing exchange rate or overpayment",
      content: { "application/json": { schema: apiErrorSchema } },
    },
  },
});

// Outstanding Balances routes

const listReceivablesRoute = createRoute({
  method: "get",
  path: "/api/billing/receivables",
  tags: ["Billing"],
  middleware: [requirePermission("receipts", "read")] as const,
  request: { query: balancesQuerySchema },
  responses: {
    200: {
      description: "Outstanding receivables (Por cobrar)",
      content: { "application/json": { schema: listReceivablesResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

const listPayablesRoute = createRoute({
  method: "get",
  path: "/api/billing/payables",
  tags: ["Billing"],
  middleware: [requirePermission("payments", "read")] as const,
  request: { query: balancesQuerySchema },
  responses: {
    200: {
      description: "Outstanding payables (Por pagar)",
      content: { "application/json": { schema: listPayablesResponseSchema } },
    },
    401: {
      description: "Unauthorized",
      content: { "application/json": { schema: apiErrorSchema } },
    },
    403: { description: "Forbidden", content: { "application/json": { schema: apiErrorSchema } } },
  },
});

export function createBillingRoutes(db: Database): OpenAPIHono<AppEnv> {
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

  app.openapi(listReceiptsRoute, async (c) => {
    const res = await listReceipts(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(receiptToDto) }, 200);
  });

  app.openapi(getReceiptRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: receiptToDto(res.value) }, 200);
  });

  app.openapi(createReceiptRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createReceipt(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: receiptToDto(res.value) }, 201);
  });

  app.openapi(updateReceiptRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updateReceipt(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: receiptToDto(res.value) }, 200);
  });

  app.openapi(deleteReceiptRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deleteReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issueReceiptRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issueReceipt(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: receiptToDto(res.value) }, 200);
  });

  app.openapi(listPaymentsRoute, async (c) => {
    const res = await listPayments(db);
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: res.value.map(paymentToDto) }, 200);
  });

  app.openapi(getPaymentRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await getPayment(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: paymentToDto(res.value) }, 200);
  });

  app.openapi(createPaymentRoute, async (c) => {
    const body = c.req.valid("json");
    const res = await createPayment(db, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: paymentToDto(res.value) }, 201);
  });

  app.openapi(updatePaymentRoute, async (c) => {
    const { id } = c.req.valid("param");
    const body = c.req.valid("json");
    const res = await updatePayment(db, id, body);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: paymentToDto(res.value) }, 200);
  });

  app.openapi(deletePaymentRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await deletePayment(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json(res.value, 200);
  });

  app.openapi(issuePaymentRoute, async (c) => {
    const { id } = c.req.valid("param");
    const res = await issuePayment(db, id);
    if (!res.ok) {
      const mapped = mapDomainError(res);
      return c.json(mapped.body, mapped.status);
    }
    return c.json({ item: paymentToDto(res.value) }, 200);
  });

  app.openapi(listReceivablesRoute, async (c) => {
    const { onlyOpen } = c.req.valid("query");
    const res = await listReceivableBalances(db, onlyOpen === "true");
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: [...res.value.items], totals: res.value.totals }, 200);
  });

  app.openapi(listPayablesRoute, async (c) => {
    const { onlyOpen } = c.req.valid("query");
    const res = await listPayableBalances(db, onlyOpen === "true");
    if (!res.ok) return c.json({ error: "INTERNAL_ERROR" }, 403);
    return c.json({ items: [...res.value.items], totals: res.value.totals }, 200);
  });

  return app;
}
