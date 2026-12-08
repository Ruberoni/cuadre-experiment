# `catalog` Module

Owns `Product` master data (SKU, name, unit of measure, USD sale price excluding IVA, and IVA rate).

## Boundaries

- Schema: `pgSchema("catalog")` (`catalog.products`).
- Public API: `index.ts` only. No other module may import from `domain/`, `application/`, `infrastructure/`, or `http/`.
- `domain/` must stay pure: no Drizzle, Hono, or I/O imports.

## Domain rules

- `sku` is stored trimmed and uppercased, 1..20 characters matching `/^[A-Z0-9-]+$/`, and must be unique.
- `salePrice` is a `Money` value object in `USD` (integer minor units, strictly positive), excluding IVA.
- `unitOfMeasure` is one of `UNIT`, `BOX`, `BULK`, `KILOGRAM`, `LITER`.
- `ivaRate` is one of `GENERAL` (16%), `REDUCED` (8%), `EXEMPT` (0%).
