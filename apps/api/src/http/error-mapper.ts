import type { ApiError } from "@cuadre/contracts";
import type { ValidationFailure } from "@cuadre/shared-kernel";

export const DOMAIN_ERROR_STATUS = {
  VALIDATION_ERROR: 400,
  INVALID_INPUT: 400,
  FUTURE_DOCUMENT_DATE: 400,
  RATE_DATE_TOO_FAR_IN_FUTURE: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  PRODUCT_NOT_FOUND: 404,
  EXCHANGE_RATE_NOT_FOUND: 404,
  PARTNER_NOT_FOUND: 404,
  PURCHASE_ORDER_NOT_FOUND: 404,
  GOODS_RECEIPT_NOT_FOUND: 404,
  SALES_ORDER_NOT_FOUND: 404,
  INVOICE_NOT_FOUND: 404,
  RECEIPT_NOT_FOUND: 404,
  PAYMENT_NOT_FOUND: 404,
  DUPLICATE_SKU: 409,
  DUPLICATE_EXCHANGE_RATE: 409,
  EXCHANGE_RATE_FROZEN: 409,
  DUPLICATE_RIF: 409,
  DOCUMENT_ALREADY_ISSUED: 409,
  PURCHASE_ORDER_NOT_ISSUED: 409,
  PURCHASE_ORDER_ALREADY_RECEIVED: 409,
  SALES_ORDER_NOT_ISSUED: 409,
  SALES_ORDER_ALREADY_INVOICED: 409,
  INVOICE_NOT_ISSUED: 409,
  GOODS_RECEIPT_NOT_ISSUED: 409,
  MISSING_EXCHANGE_RATE: 422,
  PARTNER_NOT_SUPPLIER: 422,
  PARTNER_NOT_CUSTOMER: 422,
  INSUFFICIENT_STOCK: 422,
  OVERPAYMENT: 422,
  ZERO_APPLIED_AMOUNT: 422,
} as const;

export type DomainErrorCode = keyof typeof DOMAIN_ERROR_STATUS;

export type MappedError<E extends DomainErrorCode> = {
  readonly status: (typeof DOMAIN_ERROR_STATUS)[E];
  readonly body: ApiError;
};

export function mapDomainError<E extends DomainErrorCode>(
  failure: { readonly ok: false; readonly error: E } | ValidationFailure<string, string>,
): MappedError<E> {
  const code = failure.error as E;
  const status = DOMAIN_ERROR_STATUS[code];

  if ("issues" in failure) {
    return {
      status,
      body: {
        error: "VALIDATION_ERROR",
        issues: [...failure.issues],
      },
    };
  }

  return {
    status,
    body: {
      error: failure.error,
    },
  };
}
