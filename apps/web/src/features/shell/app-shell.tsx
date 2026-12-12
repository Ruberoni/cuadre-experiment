import type { CurrentUser } from "@cuadre/contracts";
import { Link, Outlet, useNavigate, useRouterState } from "@tanstack/react-router";
import {
  ArrowLeftRight,
  BookOpen,
  ClipboardList,
  FileText,
  LogOut,
  Package,
  PackageCheck,
  Receipt,
  Scale,
  ShoppingCart,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useSignOut } from "@/features/auth/use-current-user";
import { getNavItemsForRole, type NavPath } from "@/features/shell/navigation";
import { cn } from "@/lib/utils";
import { ROLE_LABELS } from "@/messages";

export type AppShellProps = {
  readonly user: CurrentUser;
};

const NAV_ICONS: Readonly<Record<NavPath, React.ComponentType<{ className?: string }>>> = {
  "/products": Package,
  "/exchange-rates": ArrowLeftRight,
  "/partners": Users,
  "/purchase-orders": ClipboardList,
  "/goods-receipts": PackageCheck,
  "/kardex": BookOpen,
  "/sales-orders": ShoppingCart,
  "/invoices": FileText,
  "/billing": Receipt,
  "/balances": Scale,
};

export function AppShell({ user }: AppShellProps) {
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const signOutMutation = useSignOut();
  const navItems = getNavItemsForRole(user.role);

  async function handleSignOut() {
    await signOutMutation.mutateAsync();
    await navigate({ to: "/login" });
  }

  return (
    <div className="flex min-h-screen w-full min-w-[1280px] bg-background text-foreground print:block print:min-w-0 print:bg-surface">
      <aside
        aria-label="Navegación principal"
        className="flex w-56 shrink-0 flex-col border-r border-sidebar-border bg-sidebar text-sidebar-foreground print:hidden"
      >
        <div className="flex h-12 items-center border-b border-sidebar-border px-4">
          <span className="text-base font-semibold tracking-tight text-foreground">Cuadre</span>
        </div>

        <nav className="flex-1 space-y-1 p-2">
          {navItems.map((item) => {
            const isActive = pathname === item.to || pathname.startsWith(`${item.to}/`);
            const Icon = NAV_ICONS[item.to];
            return (
              <Link
                key={item.id}
                to={item.to}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "flex h-8 items-center gap-2 rounded-sm px-2.5 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  isActive
                    ? "bg-sidebar-active text-sidebar-active-foreground"
                    : "text-foreground hover:bg-surface-muted",
                )}
              >
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-sidebar-border p-3">
          <div className="mb-2 flex flex-col gap-1">
            <span className="truncate text-xs font-medium text-foreground">{user.name}</span>
            <span className="truncate text-xs text-foreground-muted">{user.email}</span>
            <div className="pt-0.5">
              <Badge variant="primary">{ROLE_LABELS[user.role]}</Badge>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            className="w-full justify-start"
            onClick={() => void handleSignOut()}
            disabled={signOutMutation.isPending}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Cerrar sesión</span>
          </Button>
        </div>
      </aside>

      <main className="flex-1 overflow-x-auto px-6 py-5 print:overflow-visible print:p-0">
        <div className="mx-auto max-w-6xl print:max-w-none">
          <Outlet />
        </div>
      </main>
    </div>
  );
}
