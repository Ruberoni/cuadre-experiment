import {
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  useNavigate,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useEffect } from "react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { LoginScreen } from "@/features/auth/login-screen";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { BillingScreen } from "@/features/billing/billing-screen";
import { OutstandingBalancesScreen } from "@/features/billing/outstanding-balances-screen";
import { ProductsScreen } from "@/features/catalog/products-screen";
import { ExchangeRatesScreen } from "@/features/exchange-rates/exchange-rates-screen";
import { KardexScreen } from "@/features/inventory/kardex-screen";
import { PartnersScreen } from "@/features/partners/partners-screen";
import { GoodsReceiptsScreen } from "@/features/purchasing/goods-receipts-screen";
import { PurchaseOrdersScreen } from "@/features/purchasing/purchase-orders-screen";
import { InvoiceDetailScreen } from "@/features/sales/invoice-detail-screen";
import { InvoicesScreen } from "@/features/sales/invoices-screen";
import { SalesOrdersScreen } from "@/features/sales/sales-orders-screen";
import { AppShell } from "@/features/shell/app-shell";
import { canAccessRoute, type NavPath } from "@/features/shell/navigation";

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

function RoleGuard({ path, children }: { readonly path: NavPath; readonly children: ReactNode }) {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  if (!canAccessRoute(user.role, path)) {
    return (
      <section aria-labelledby="forbidden-heading" className="space-y-4">
        <h1 id="forbidden-heading" className="text-xl font-semibold tracking-tight text-foreground">
          Acceso restringido
        </h1>
        <Alert variant="destructive">
          No tienes permisos para acceder a esta sección con tu rol actual.
        </Alert>
        <Button variant="outline" size="sm" asChild>
          <Link to="/products">Volver a Productos</Link>
        </Button>
      </section>
    );
  }
  return <>{children}</>;
}

function LoginRouteComponent() {
  const navigate = useNavigate();
  const { data: user, isLoading } = useCurrentUser();

  useEffect(() => {
    if (!isLoading && user) {
      void navigate({ to: "/products", replace: true });
    }
  }, [isLoading, user, navigate]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-foreground-muted">
        Verificando sesión...
      </div>
    );
  }

  return <LoginScreen />;
}

function AuthenticatedLayout() {
  const navigate = useNavigate();
  const { data: user, isLoading } = useCurrentUser();

  useEffect(() => {
    if (!isLoading && !user) {
      void navigate({ to: "/login", replace: true });
    }
  }, [isLoading, user, navigate]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background text-sm text-foreground-muted">
        Verificando sesión...
      </div>
    );
  }

  return <AppShell user={user} />;
}

function ProductsRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/products">
      <ProductsScreen user={user} />
    </RoleGuard>
  );
}

function ExchangeRatesRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/exchange-rates">
      <ExchangeRatesScreen user={user} />
    </RoleGuard>
  );
}

function PartnersRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/partners">
      <PartnersScreen user={user} />
    </RoleGuard>
  );
}

function PurchaseOrdersRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/purchase-orders">
      <PurchaseOrdersScreen user={user} />
    </RoleGuard>
  );
}

function GoodsReceiptsRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/goods-receipts">
      <GoodsReceiptsScreen user={user} />
    </RoleGuard>
  );
}

function KardexRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/kardex">
      <KardexScreen />
    </RoleGuard>
  );
}

function SalesOrdersRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/sales-orders">
      <SalesOrdersScreen user={user} />
    </RoleGuard>
  );
}

function InvoicesRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/invoices">
      <InvoicesScreen user={user} />
    </RoleGuard>
  );
}

function InvoiceDetailRouteComponent() {
  const { data: user } = useCurrentUser();
  const { invoiceId } = invoiceDetailRoute.useParams();
  if (!user) return null;
  return (
    <RoleGuard path="/invoices">
      <InvoiceDetailScreen user={user} invoiceId={invoiceId} />
    </RoleGuard>
  );
}

type BillingSearch = {
  tab?: "receipts" | "payments" | undefined;
  invoiceId?: string | undefined;
  goodsReceiptId?: string | undefined;
};

function BillingRouteComponent() {
  const { data: user } = useCurrentUser();
  const search = billingRoute.useSearch();
  if (!user) return null;
  return (
    <RoleGuard path="/billing">
      <BillingScreen
        user={user}
        initialTab={search.tab}
        preselectedInvoiceId={search.invoiceId}
        preselectedGoodsReceiptId={search.goodsReceiptId}
      />
    </RoleGuard>
  );
}

function BalancesRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return (
    <RoleGuard path="/balances">
      <OutstandingBalancesScreen user={user} />
    </RoleGuard>
  );
}

function IndexRedirectComponent() {
  const navigate = useNavigate();
  const { data: user, isLoading } = useCurrentUser();

  useEffect(() => {
    if (isLoading) return;
    if (user) {
      void navigate({ to: "/products", replace: true });
    } else {
      void navigate({ to: "/login", replace: true });
    }
  }, [isLoading, user, navigate]);

  return null;
}

const loginRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/login",
  component: LoginRouteComponent,
});

const authenticatedRoute = createRoute({
  getParentRoute: () => rootRoute,
  id: "authenticated",
  component: AuthenticatedLayout,
});

const productsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/products",
  component: ProductsRouteComponent,
});

const exchangeRatesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/exchange-rates",
  component: ExchangeRatesRouteComponent,
});

const partnersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/partners",
  component: PartnersRouteComponent,
});

const purchaseOrdersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/purchase-orders",
  component: PurchaseOrdersRouteComponent,
});

const goodsReceiptsRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/goods-receipts",
  component: GoodsReceiptsRouteComponent,
});

const kardexRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/kardex",
  component: KardexRouteComponent,
});

const salesOrdersRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/sales-orders",
  component: SalesOrdersRouteComponent,
});

const invoicesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/invoices",
  component: InvoicesRouteComponent,
});

const invoiceDetailRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/invoices/$invoiceId",
  component: InvoiceDetailRouteComponent,
});

const billingRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/billing",
  validateSearch: (search: Record<string, unknown>): BillingSearch => ({
    tab: search.tab === "receipts" || search.tab === "payments" ? search.tab : undefined,
    invoiceId: typeof search.invoiceId === "string" ? search.invoiceId : undefined,
    goodsReceiptId: typeof search.goodsReceiptId === "string" ? search.goodsReceiptId : undefined,
  }),
  component: BillingRouteComponent,
});

const balancesRoute = createRoute({
  getParentRoute: () => authenticatedRoute,
  path: "/balances",
  component: BalancesRouteComponent,
});

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: IndexRedirectComponent,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  authenticatedRoute.addChildren([
    productsRoute,
    exchangeRatesRoute,
    partnersRoute,
    purchaseOrdersRoute,
    goodsReceiptsRoute,
    kardexRoute,
    salesOrdersRoute,
    invoicesRoute,
    invoiceDetailRoute,
    billingRoute,
    balancesRoute,
  ]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
