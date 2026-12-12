import type {
  DocumentStatus,
  IvaRate,
  Role,
  StockMovementDirection,
  UnitOfMeasure,
} from "@cuadre/contracts";

/**
 * Canonical Spanish UI copy and error messages derived from docs/GLOSSARY.md.
 */

export const ROLE_LABELS: Readonly<Record<Role, string>> = {
  admin: "Administrador",
  sales: "Ventas",
  purchasing: "Compras",
  warehouse: "Almacén",
};

export const UNIT_OF_MEASURE_LABELS: Readonly<Record<UnitOfMeasure, string>> = {
  UNIT: "Unidad",
  BOX: "Caja",
  BULK: "Bulto",
  KILOGRAM: "Kilogramo",
  LITER: "Litro",
};

export const IVA_RATE_LABELS: Readonly<Record<IvaRate, string>> = {
  GENERAL: "General (16%)",
  REDUCED: "Reducida (8%)",
  EXEMPT: "Exento",
};

export const IVA_RATE_SHORT_LABELS: Readonly<Record<IvaRate, string>> = {
  GENERAL: "IVA 16%",
  REDUCED: "IVA 8%",
  EXEMPT: "Exento",
};

export const DOCUMENT_STATUS_LABELS: Readonly<Record<DocumentStatus, string>> = {
  DRAFT: "Borrador",
  ISSUED: "Emitido",
};

export const STOCK_MOVEMENT_DIRECTION_LABELS: Readonly<Record<StockMovementDirection, string>> = {
  INBOUND: "Entrada",
  OUTBOUND: "Salida",
};

export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  UNAUTHORIZED: "Tu sesión ha expirado. Inicia sesión nuevamente.",
  FORBIDDEN: "No tienes permisos para realizar esta acción.",
  INVALID_CREDENTIALS: "Correo electrónico o contraseña incorrectos.",
  DUPLICATE_SKU: "Ya existe un producto con ese código / SKU.",
  PRODUCT_NOT_FOUND: "El producto solicitado no existe.",
  DUPLICATE_EXCHANGE_RATE: "Ya existe una tasa BCV registrada para esa fecha.",
  EXCHANGE_RATE_NOT_FOUND: "La tasa BCV solicitada no existe.",
  EXCHANGE_RATE_FROZEN:
    "Esta tasa BCV está congelada por un documento emitido y no puede modificarse.",
  MISSING_EXCHANGE_RATE: "No existe una tasa BCV registrada en o antes de la fecha del documento.",
  RATE_DATE_TOO_FAR_IN_FUTURE: "Solo puedes registrar tasas BCV hasta 7 días hacia adelante.",
  DUPLICATE_RIF: "Ya existe un tercero registrado con ese RIF.",
  PARTNER_NOT_FOUND: "El tercero solicitado no existe.",
  PARTNER_NOT_SUPPLIER: "El tercero seleccionado no está marcado como proveedor.",
  PARTNER_NOT_CUSTOMER: "El tercero seleccionado no está marcado como cliente.",
  PURCHASE_ORDER_NOT_FOUND: "La orden de compra solicitada no existe.",
  PURCHASE_ORDER_NOT_ISSUED: "La orden de compra debe estar emitida antes de recibir mercancía.",
  PURCHASE_ORDER_ALREADY_RECEIVED: "Esta orden de compra ya tiene una recepción de mercancía.",
  GOODS_RECEIPT_NOT_FOUND: "La recepción de mercancía solicitada no existe.",
  GOODS_RECEIPT_NOT_ISSUED:
    "La recepción de mercancía debe estar emitida antes de registrar pagos.",
  SALES_ORDER_NOT_FOUND: "El pedido solicitado no existe.",
  SALES_ORDER_NOT_ISSUED: "El pedido debe estar emitido antes de generar una factura.",
  SALES_ORDER_ALREADY_INVOICED: "Este pedido ya tiene una factura asociada.",
  INVOICE_NOT_FOUND: "La factura solicitada no existe.",
  INVOICE_NOT_ISSUED: "La factura debe estar emitida antes de registrar cobros.",
  RECEIPT_NOT_FOUND: "El cobro solicitado no existe.",
  PAYMENT_NOT_FOUND: "El pago solicitado no existe.",
  DOCUMENT_ALREADY_ISSUED: "Este documento ya fue emitido y no puede modificarse ni eliminarse.",
  FUTURE_DOCUMENT_DATE: "La fecha del documento no puede estar en el futuro.",
  INSUFFICIENT_STOCK: "No hay existencia suficiente para completar el movimiento.",
  OVERPAYMENT: "El monto aplicado supera el saldo pendiente del documento.",
  ZERO_APPLIED_AMOUNT: "El monto convertido a la moneda del documento debe ser mayor que cero.",
  VALIDATION_ERROR: "Revisa los campos marcados antes de continuar.",
  NETWORK_ERROR: "No se pudo conectar con el servidor. Intenta nuevamente.",
  UNKNOWN_ERROR: "Ocurrió un error inesperado. Intenta nuevamente.",
};

export const FIELD_VALIDATION_MESSAGES = {
  skuRequired: "El código / SKU es obligatorio.",
  skuTooLong: "El código / SKU no puede superar los 20 caracteres.",
  skuInvalidFormat: "Usa solo letras, dígitos y guiones (sin espacios).",
  nameRequired: "El nombre del producto es obligatorio.",
  nameTooLong: "El nombre no puede superar los 120 caracteres.",
  priceInvalid: "Ingresa un monto válido en formato venezolano (ej. 12,50).",
  priceMustBePositive: "El precio de venta debe ser mayor que cero.",
  emailRequired: "Ingresa tu correo electrónico.",
  emailInvalid: "Ingresa un correo electrónico válido.",
  passwordRequired: "Ingresa tu contraseña.",
  dateRequired: "La fecha es obligatoria.",
  rateInvalid: "Ingresa una tasa válida con hasta 8 decimales (ej. 40,25000000).",
  rateMustBePositive: "La tasa BCV debe ser mayor que cero.",
  rifRequired: "El RIF es obligatorio.",
  rifInvalid: "Ingresa un RIF venezolano válido (ej. J-00006372-9).",
  legalNameRequired: "La razón social es obligatoria.",
  partnerRoleRequired: "Selecciona al menos un tipo: Proveedor o Cliente.",
  supplierRequired: "Selecciona un proveedor.",
  customerRequired: "Selecciona un cliente.",
  productRequired: "Selecciona un producto.",
  quantityInvalid: "Ingresa una cantidad válida.",
  quantityIntegerOnly: "Esta unidad de medida solo admite números enteros.",
  quantityExceedsOrdered: "La cantidad recibida no puede superar la cantidad ordenada.",
  costInvalid: "Ingresa un costo unitario válido mayor que cero.",
  unitPriceInvalid: "Ingresa un precio unitario válido mayor que cero.",
  supplierInvoiceRequired: "El N.º de factura del proveedor es obligatorio.",
  controlNumberRequired: "El N.º de control es obligatorio.",
  purchaseOrderRequired: "Selecciona una orden de compra emitida.",
  salesOrderRequired: "Selecciona un pedido emitido.",
  invoiceRequired: "Selecciona una factura emitida con saldo pendiente.",
  goodsReceiptRequired: "Selecciona una recepción emitida con saldo pendiente.",
  amountInvalid: "Ingresa un monto válido mayor que cero.",
  linesRequired: "Agrega al menos una línea.",
  positiveReceivedRequired: "Debes recibir al menos una unidad en alguna línea.",
} as const;

export function getApiErrorMessage(code: string | undefined): string {
  if (!code) {
    return ERROR_MESSAGES.UNKNOWN_ERROR ?? "Ocurrió un error inesperado.";
  }
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.UNKNOWN_ERROR ?? "Ocurrió un error inesperado.";
}
