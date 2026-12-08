import type { IvaRate, Role, UnitOfMeasure } from "@cuadre/contracts";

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

export const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  UNAUTHORIZED: "Tu sesión ha expirado. Inicia sesión nuevamente.",
  FORBIDDEN: "No tienes permisos para realizar esta acción.",
  INVALID_CREDENTIALS: "Correo electrónico o contraseña incorrectos.",
  DUPLICATE_SKU: "Ya existe un producto con ese código / SKU.",
  PRODUCT_NOT_FOUND: "El producto solicitado no existe.",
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
} as const;

export function getApiErrorMessage(code: string | undefined): string {
  if (!code) {
    return ERROR_MESSAGES.UNKNOWN_ERROR ?? "Ocurrió un error inesperado.";
  }
  return ERROR_MESSAGES[code] ?? ERROR_MESSAGES.UNKNOWN_ERROR ?? "Ocurrió un error inesperado.";
}
