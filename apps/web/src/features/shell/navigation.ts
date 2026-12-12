import type { Role } from "@cuadre/contracts";

export type NavPath =
  | "/products"
  | "/exchange-rates"
  | "/partners"
  | "/purchase-orders"
  | "/goods-receipts"
  | "/kardex"
  | "/sales-orders"
  | "/invoices"
  | "/billing"
  | "/balances";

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
  {
    id: "sales-orders",
    label: "Pedidos",
    to: "/sales-orders",
    allowedRoles: ["admin", "sales", "warehouse"],
  },
  {
    id: "invoices",
    label: "Facturas",
    to: "/invoices",
    allowedRoles: ["admin", "sales"],
  },
  {
    id: "billing",
    label: "Cobros y pagos",
    to: "/billing",
    allowedRoles: ["admin", "sales", "purchasing"],
  },
  {
    id: "balances",
    label: "Saldos pendientes",
    to: "/balances",
    allowedRoles: ["admin", "sales", "purchasing"],
  },
];

export function getNavItemsForRole(role: Role): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

export function canAccessRoute(role: Role, path: NavPath): boolean {
  const item = NAV_ITEMS.find((nav) => nav.to === path);
  return item ? item.allowedRoles.includes(role) : false;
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

export function canWriteSalesOrders(role: Role): boolean {
  return role === "admin" || role === "sales";
}

export function canWriteInvoices(role: Role): boolean {
  return role === "admin" || role === "sales";
}

export function canAccessReceipts(role: Role): boolean {
  return role === "admin" || role === "sales";
}

export function canAccessPayments(role: Role): boolean {
  return role === "admin" || role === "purchasing";
}
