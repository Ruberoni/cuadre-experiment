import type { Role } from "@cuadre/contracts";

export type NavItem = {
  readonly id: string;
  readonly label: string;
  readonly to: "/products";
  readonly allowedRoles: readonly Role[];
};

/**
 * Navigation items filtered by role per docs/PLAN.md.
 * Additional screens (BCV rates, partners, purchasing, sales, billing, kardex)
 * will be added in Milestones 2 and 3.
 */
const NAV_ITEMS: readonly NavItem[] = [
  {
    id: "products",
    label: "Productos",
    to: "/products",
    allowedRoles: ["admin", "sales", "purchasing", "warehouse"],
  },
];

export function getNavItemsForRole(role: Role): readonly NavItem[] {
  return NAV_ITEMS.filter((item) => item.allowedRoles.includes(role));
}

export function canWriteProducts(role: Role): boolean {
  return role === "admin";
}
