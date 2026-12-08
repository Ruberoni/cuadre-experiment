import { describe, expect, it } from "vitest";
import { can, type Resource } from "./rbac.ts";

describe("RBAC role matrix (docs/PLAN.md)", () => {
  it("denies unknown or missing roles by default", () => {
    expect(can(undefined, "products", "read")).toBe(false);
    expect(can("", "products", "read")).toBe(false);
    expect(can("guest", "products", "read")).toBe(false);
    expect(can("superadmin", "users", "write")).toBe(false);
  });

  it("enforces admin permissions", () => {
    const readWriteResources: Resource[] = [
      "products",
      "exchange_rates",
      "customers",
      "sales_orders",
      "invoices",
      "receipts",
      "suppliers",
      "purchase_orders",
      "payments",
      "goods_receipts",
      "users",
    ];
    for (const resource of readWriteResources) {
      expect(can("admin", resource, "read")).toBe(true);
      expect(can("admin", resource, "write")).toBe(true);
    }
    expect(can("admin", "kardex", "read")).toBe(true);
    expect(can("admin", "kardex", "write")).toBe(false);
    expect(can("admin", "on_hand", "read")).toBe(true);
    expect(can("admin", "on_hand", "write")).toBe(false);
  });

  it("enforces sales permissions", () => {
    expect(can("sales", "products", "read")).toBe(true);
    expect(can("sales", "products", "write")).toBe(false);
    expect(can("sales", "exchange_rates", "read")).toBe(true);
    expect(can("sales", "exchange_rates", "write")).toBe(false);

    for (const resource of ["customers", "sales_orders", "invoices", "receipts"] as const) {
      expect(can("sales", resource, "read")).toBe(true);
      expect(can("sales", resource, "write")).toBe(true);
    }

    expect(can("sales", "on_hand", "read")).toBe(true);
    expect(can("sales", "on_hand", "write")).toBe(false);

    for (const resource of [
      "suppliers",
      "purchase_orders",
      "payments",
      "goods_receipts",
      "kardex",
      "users",
    ] as const) {
      expect(can("sales", resource, "read")).toBe(false);
      expect(can("sales", resource, "write")).toBe(false);
    }
  });

  it("enforces purchasing permissions", () => {
    expect(can("purchasing", "products", "read")).toBe(true);
    expect(can("purchasing", "products", "write")).toBe(false);
    expect(can("purchasing", "exchange_rates", "read")).toBe(true);
    expect(can("purchasing", "exchange_rates", "write")).toBe(false);

    for (const resource of ["suppliers", "purchase_orders", "payments"] as const) {
      expect(can("purchasing", resource, "read")).toBe(true);
      expect(can("purchasing", resource, "write")).toBe(true);
    }

    expect(can("purchasing", "goods_receipts", "read")).toBe(true);
    expect(can("purchasing", "goods_receipts", "write")).toBe(false);
    expect(can("purchasing", "kardex", "read")).toBe(true);
    expect(can("purchasing", "kardex", "write")).toBe(false);
    expect(can("purchasing", "on_hand", "read")).toBe(true);
    expect(can("purchasing", "on_hand", "write")).toBe(false);

    for (const resource of [
      "customers",
      "sales_orders",
      "invoices",
      "receipts",
      "users",
    ] as const) {
      expect(can("purchasing", resource, "read")).toBe(false);
      expect(can("purchasing", resource, "write")).toBe(false);
    }
  });

  it("enforces warehouse permissions", () => {
    expect(can("warehouse", "products", "read")).toBe(true);
    expect(can("warehouse", "products", "write")).toBe(false);
    expect(can("warehouse", "exchange_rates", "read")).toBe(true);
    expect(can("warehouse", "exchange_rates", "write")).toBe(false);

    expect(can("warehouse", "sales_orders", "read")).toBe(true);
    expect(can("warehouse", "sales_orders", "write")).toBe(false);
    expect(can("warehouse", "purchase_orders", "read")).toBe(true);
    expect(can("warehouse", "purchase_orders", "write")).toBe(false);

    expect(can("warehouse", "goods_receipts", "read")).toBe(true);
    expect(can("warehouse", "goods_receipts", "write")).toBe(true);

    expect(can("warehouse", "kardex", "read")).toBe(true);
    expect(can("warehouse", "kardex", "write")).toBe(false);
    expect(can("warehouse", "on_hand", "read")).toBe(true);
    expect(can("warehouse", "on_hand", "write")).toBe(false);

    for (const resource of [
      "customers",
      "invoices",
      "receipts",
      "suppliers",
      "payments",
      "users",
    ] as const) {
      expect(can("warehouse", resource, "read")).toBe(false);
      expect(can("warehouse", resource, "write")).toBe(false);
    }
  });
});
