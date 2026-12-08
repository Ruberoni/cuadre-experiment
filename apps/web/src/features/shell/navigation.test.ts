import { describe, expect, it } from "vitest";
import { canWriteProducts, getNavItemsForRole } from "./navigation.ts";

describe("App shell role-based navigation", () => {
  it("shows Productos to all four MVP roles", () => {
    for (const role of ["admin", "sales", "purchasing", "warehouse"] as const) {
      const items = getNavItemsForRole(role);
      expect(items.map((item) => item.to)).toContain("/products");
    }
  });

  it("grants product write capability only to admin", () => {
    expect(canWriteProducts("admin")).toBe(true);
    expect(canWriteProducts("sales")).toBe(false);
    expect(canWriteProducts("purchasing")).toBe(false);
    expect(canWriteProducts("warehouse")).toBe(false);
  });
});
