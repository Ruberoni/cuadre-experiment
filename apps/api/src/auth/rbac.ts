import { ROLES, type Role } from "@cuadre/contracts";

export type Resource =
  | "products"
  | "exchange_rates"
  | "customers"
  | "sales_orders"
  | "invoices"
  | "receipts"
  | "suppliers"
  | "purchase_orders"
  | "payments"
  | "goods_receipts"
  | "kardex"
  | "on_hand"
  | "users";

export type Action = "read" | "write";

/**
 * Complete deny-by-default role matrix from docs/PLAN.md.
 * "write" implicitly grants "read" for that resource.
 */
const ROLE_MATRIX: Readonly<Record<Role, Readonly<Partial<Record<Resource, readonly Action[]>>>>> =
  {
    admin: {
      products: ["read", "write"],
      exchange_rates: ["read", "write"],
      customers: ["read", "write"],
      sales_orders: ["read", "write"],
      invoices: ["read", "write"],
      receipts: ["read", "write"],
      suppliers: ["read", "write"],
      purchase_orders: ["read", "write"],
      payments: ["read", "write"],
      goods_receipts: ["read", "write"],
      kardex: ["read"],
      on_hand: ["read"],
      users: ["read", "write"],
    },
    sales: {
      products: ["read"],
      exchange_rates: ["read"],
      customers: ["read", "write"],
      sales_orders: ["read", "write"],
      invoices: ["read", "write"],
      receipts: ["read", "write"],
      on_hand: ["read"],
    },
    purchasing: {
      products: ["read"],
      exchange_rates: ["read"],
      suppliers: ["read", "write"],
      purchase_orders: ["read", "write"],
      payments: ["read", "write"],
      goods_receipts: ["read"],
      kardex: ["read"],
      on_hand: ["read"],
    },
    warehouse: {
      products: ["read"],
      exchange_rates: ["read"],
      sales_orders: ["read"],
      purchase_orders: ["read"],
      goods_receipts: ["read", "write"],
      kardex: ["read"],
      on_hand: ["read"],
    },
  };

export function isRole(value: string): value is Role {
  return (ROLES as readonly string[]).includes(value);
}

export function can(role: string | undefined, resource: Resource, action: Action): boolean {
  if (!role || !isRole(role)) {
    return false;
  }
  const allowedActions = ROLE_MATRIX[role][resource];
  if (!allowedActions) {
    return false;
  }
  return allowedActions.includes(action);
}
