import {
  IVA_RATES,
  type IvaRate,
  SKU_MAX_LENGTH,
  SKU_PATTERN,
  UNITS_OF_MEASURE,
  type UnitOfMeasure,
} from "@cuadre/contracts";
import {
  createMoney,
  invalid,
  type Money,
  type Ok,
  ok,
  type ValidationFailure,
  type ValidationIssue,
} from "@cuadre/shared-kernel";

export type Product = {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly salePrice: Money;
  readonly ivaRate: IvaRate;
  readonly createdAt: Date;
  readonly updatedAt: Date;
};

export type ProductField = "sku" | "name" | "unitOfMeasure" | "salePriceMinor" | "ivaRate";

export type ProductValidationCode =
  | "REQUIRED"
  | "TOO_LONG"
  | "INVALID_FORMAT"
  | "INVALID_OPTION"
  | "MUST_BE_POSITIVE_INTEGER";

export type ProductValidationFailure = ValidationFailure<ProductField, ProductValidationCode>;

export type ProductInput = {
  readonly sku: string;
  readonly name: string;
  readonly unitOfMeasure: string;
  readonly salePriceMinor: number;
  readonly ivaRate: string;
};

export type ValidatedProductData = {
  readonly sku: string;
  readonly name: string;
  readonly unitOfMeasure: UnitOfMeasure;
  readonly salePrice: Money;
  readonly ivaRate: IvaRate;
};

const NAME_MAX_LENGTH = 120;

export function normalizeSku(raw: string): string {
  return raw.trim().toUpperCase();
}

export function validateProductInput(
  input: ProductInput,
): Ok<ValidatedProductData> | ProductValidationFailure {
  const issues: ValidationIssue<ProductField, ProductValidationCode>[] = [];

  const sku = normalizeSku(input.sku);
  if (sku.length === 0) {
    issues.push({ field: "sku", code: "REQUIRED" });
  } else if (sku.length > SKU_MAX_LENGTH) {
    issues.push({ field: "sku", code: "TOO_LONG" });
  } else if (!SKU_PATTERN.test(sku)) {
    issues.push({ field: "sku", code: "INVALID_FORMAT" });
  }

  const name = input.name.trim();
  if (name.length === 0) {
    issues.push({ field: "name", code: "REQUIRED" });
  } else if (name.length > NAME_MAX_LENGTH) {
    issues.push({ field: "name", code: "TOO_LONG" });
  }

  const isValidUnit = (UNITS_OF_MEASURE as readonly string[]).includes(input.unitOfMeasure);
  if (!isValidUnit) {
    issues.push({ field: "unitOfMeasure", code: "INVALID_OPTION" });
  }

  const isValidIva = (IVA_RATES as readonly string[]).includes(input.ivaRate);
  if (!isValidIva) {
    issues.push({ field: "ivaRate", code: "INVALID_OPTION" });
  }

  const priceResult = createMoney(input.salePriceMinor, "USD");
  if (!priceResult.ok || priceResult.value.amountMinor <= 0) {
    issues.push({ field: "salePriceMinor", code: "MUST_BE_POSITIVE_INTEGER" });
  }

  if (issues.length > 0 || !priceResult.ok) {
    return invalid(issues);
  }

  return ok({
    sku,
    name,
    unitOfMeasure: input.unitOfMeasure as UnitOfMeasure,
    salePrice: priceResult.value,
    ivaRate: input.ivaRate as IvaRate,
  });
}
