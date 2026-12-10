import { describe, expect, it } from "vitest";
import {
  canWriteCustomers,
  canWriteExchangeRates,
  canWriteGoodsReceipts,
  canWriteProducts,
  canWritePurchaseOrders,
  canWriteSuppliers,
  getNavItemsForRole,
} from "./navigation";

describe("shell navigation & role permissions", () => {
  it("shows exact Milestone 2 screens per role from docs/PLAN.md", () => {
    expect(getNavItemsForRole("admin").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
      "purchase-orders",
      "goods-receipts",
      "kardex",
    ]);
    expect(getNavItemsForRole("sales").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
    ]);
    expect(getNavItemsForRole("purchasing").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "partners",
      "purchase-orders",
      "goods-receipts",
      "kardex",
    ]);
    expect(getNavItemsForRole("warehouse").map((i) => i.id)).toEqual([
      "products",
      "exchange-rates",
      "purchase-orders",
      "goods-receipts",
      "kardex",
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
  });
});
