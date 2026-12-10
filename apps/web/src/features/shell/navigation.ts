import type { Role } from "@cuadre/contracts";

export type NavPath =
  | "/products"
  | "/exchange-rates"
  | "/partners"
  | "/purchase-orders"
  | "/goods-receipts"
  | "/kardex";

export type NavItem = {
  readonly id: string;
  readonly label: string;
  readonly to: NavPath;
  readonly allowedRoles: readonly Role[];
};

/**
 * Navigation items filtered by role per docs/PLAN.md.
 */
const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "products",
    label: "Productos",
    to: "/products",
    allowedRoles: ["admin", "sales", "purchasing", "warehouse"],
  },
  {
    id: "exchange-rates",
    label: "Tasas BCV",
    to: "/exchange-rates",
    allowedRoles: ["admin", "sales", "purchasing", "warehouse"],
  },
  {
    id: "partners",
    label: "Terceros",
    to: "/partners",
    allowedRoles: ["admin", "sales", "purchasing"],
  },
  {
    id: "purchase-orders",
    label: "Órdenes de compra",
    to: "/purchase-orders",
    allowedRoles: ["admin", "purchasing", "warehouse"],
  },
  {
    id: "goods-receipts",
    label: "Recepciones",
    to: "/goods-receipts",
    allowedRoles: ["admin", "purchasing", "warehouse"],
  },
  {
    id: "kardex",
    label: "Kardex",
    to: "/kardex",
    allowedRoles: ["admin", "purchasing", "warehouse"],
  },
];

export function getNavItemsForRole(role: Role): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

export function canWriteProducts(role: Role): boolean {
  return role === "admin";
}

export function canWriteExchangeRates(role: Role): boolean {
  return role === "admin";
}

export function canWriteSuppliers(role: Role): boolean {
  return role === "admin" || role === "purchasing";
}

export function canWriteCustomers(role: Role): boolean {
  return role === "admin" || role === "sales";
}

export function canWritePurchaseOrders(role: Role): boolean {
  return role === "admin" || role === "purchasing";
}

export function canWriteGoodsReceipts(role: Role): boolean {
  return role === "admin" || role === "warehouse";
}
