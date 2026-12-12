import { describe, expect, it } from "vitest";
import {
  canAccessPayments,
  canAccessReceipts,
  canAccessRoute,
  canWriteCustomers,
  canWriteExchangeRates,
  canWriteGoodsReceipts,
  canWriteInvoices,
  canWriteProducts,
  canWritePurchaseOrders,
  canWriteSalesOrders,
  canWriteSuppliers,
  getNavItemsForRole,
} from "./navigation";

describe("shell navigation & role permissions", () => {
  it("shows exact MVP screens per role from docs/PLAN.md", () => {
    expect(getNavItemsForRole("admin").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
      "purchase-orders",
      "goods-receipts",
      "kardex",
      "sales-orders",
      "invoices",
      "billing",
      "balances",
    ]);
    expect(getNavItemsForRole("sales").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
      "sales-orders",
      "invoices",
      "billing",
      "balances",
    ]);
    expect(getNavItemsForRole("purchasing").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
      "purchase-orders",
      "goods-receipts",
      "kardex",
      "billing",
      "balances",
    ]);
    expect(getNavItemsForRole("warehouse").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "purchase-orders",
      "goods-receipts",
      "kardex",
      "sales-orders",
    ]);
  });

  it("checks write capabilities per role", () => {
    expect(canWriteProducts("admin")).toBe(true);
    expect(canWriteProducts("purchasing")).toBe(false);

    expect(canWriteExchangeRates("admin")).toBe(true);
    expect(canWriteExchangeRates("sales")).toBe(false);

    expect(canWriteSuppliers("purchasing")).toBe(true);
    expect(canWriteSuppliers("sales")).toBe(false);
    expect(canWriteCustomers("sales")).toBe(true);
    expect(canWriteCustomers("purchasing")).toBe(false);

    expect(canWritePurchaseOrders("purchasing")).toBe(true);
    expect(canWritePurchaseOrders("warehouse")).toBe(false);

    expect(canWriteGoodsReceipts("warehouse")).toBe(true);
    expect(canWriteGoodsReceipts("purchasing")).toBe(false);

    expect(canWriteSalesOrders("sales")).toBe(true);
    expect(canWriteSalesOrders("warehouse")).toBe(false);

    expect(canWriteInvoices("sales")).toBe(true);
    expect(canWriteInvoices("warehouse")).toBe(false);

    expect(canAccessReceipts("sales")).toBe(true);
    expect(canAccessReceipts("purchasing")).toBe(false);

    expect(canAccessPayments("purchasing")).toBe(true);
    expect(canAccessPayments("sales")).toBe(false);
  });

  it("enforces route-level role access via canAccessRoute", () => {
    expect(canAccessRoute("admin", "/invoices")).toBe(true);
    expect(canAccessRoute("sales", "/invoices")).toBe(true);
    expect(canAccessRoute("sales", "/kardex")).toBe(false);
    expect(canAccessRoute("sales", "/purchase-orders")).toBe(false);
    expect(canAccessRoute("purchasing", "/sales-orders")).toBe(false);
    expect(canAccessRoute("purchasing", "/invoices")).toBe(false);
    expect(canAccessRoute("purchasing", "/goods-receipts")).toBe(true);
    expect(canAccessRoute("warehouse", "/partners")).toBe(false);
    expect(canAccessRoute("warehouse", "/invoices")).toBe(false);
    expect(canAccessRoute("warehouse", "/billing")).toBe(false);
    expect(canAccessRoute("warehouse", "/balances")).toBe(false);
    expect(canAccessRoute("warehouse", "/sales-orders")).toBe(true);
  });
});
