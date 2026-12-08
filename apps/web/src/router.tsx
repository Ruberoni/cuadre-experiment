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

const indexRoute = createRoute({
  getParentRoute: () => rootRoute,
  path: "/",
  component: IndexRedirectComponent,
});

const routeTree = rootRoute.addChildren([
  indexRoute,
  loginRoute,
  authenticatedRoute.addChildren([productsRoute]),
]);

export const router = createRouter({ routeTree });

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
