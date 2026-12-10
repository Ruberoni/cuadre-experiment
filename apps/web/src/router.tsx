import {
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  useNavigate,
} from "@tanstack/react-router";
import { useEffect } from "react";
import { LoginScreen } from "@/features/auth/login-screen";
import { useCurrentUser } from "@/features/auth/use-current-user";
import { ProductsScreen } from "@/features/catalog/products-screen";
import { ExchangeRatesScreen } from "@/features/exchange-rates/exchange-rates-screen";
import { KardexScreen } from "@/features/inventory/kardex-screen";
import { PartnersScreen } from "@/features/partners/partners-screen";
import { GoodsReceiptsScreen } from "@/features/purchasing/goods-receipts-screen";
import { PurchaseOrdersScreen } from "@/features/purchasing/purchase-orders-screen";
import { AppShell } from "@/features/shell/app-shell";

const rootRoute = createRootRoute({
  component: () => <Outlet />,
});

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
  return <ProductsScreen user={user} />;
}

function ExchangeRatesRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return <ExchangeRatesScreen user={user} />;
}

function PartnersRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return <PartnersScreen user={user} />;
}

function PurchaseOrdersRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return <PurchaseOrdersScreen user={user} />;
}

function GoodsReceiptsRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return <GoodsReceiptsScreen user={user} />;
}

function KardexRouteComponent() {
  const { data: user } = useCurrentUser();
  if (!user) return null;
  return <KardexScreen />;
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
  ]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
