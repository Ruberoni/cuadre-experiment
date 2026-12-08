import type { CurrentUser, ProductDto } from "@cuadre/contracts";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Search } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { Input } from "@/components/ui/input";
import { ProductFormDialog } from "@/features/catalog/product-form-dialog";
import { canWriteProducts } from "@/features/shell/navigation";
import { ApiRequestError, fetchProducts } from "@/lib/api";
import { formatMoney } from "@/lib/format";
import { getApiErrorMessage, IVA_RATE_SHORT_LABELS, UNIT_OF_MEASURE_LABELS } from "@/messages";

export type ProductsScreenProps = {
  readonly user: CurrentUser;
};

export function ProductsScreen({ user }: ProductsScreenProps) {
  const [search, setSearch] = useState("");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<ProductDto | null>(null);

  const canWrite = canWriteProducts(user.role);

  const productsQuery = useQuery({
    queryKey: ["products", search],
    queryFn: () => fetchProducts(search),
  });

  function openCreateDialog() {
    setEditingProduct(null);
    setDialogOpen(true);
  }

  const openEditDialog = useCallback((product: ProductDto) => {
    setEditingProduct(product);
    setDialogOpen(true);
  }, []);

  const columns = useMemo<ColumnDef<ProductDto, unknown>[]>(() => {
    const base: ColumnDef<ProductDto, unknown>[] = [
      {
        accessorKey: "sku",
        header: "Código / SKU",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-foreground">{row.original.sku}</span>
        ),
      },
      {
        accessorKey: "name",
        header: "Nombre",
        cell: ({ row }) => <span className="font-medium text-foreground">{row.original.name}</span>,
      },
      {
        accessorKey: "unitOfMeasure",
        header: "Unidad de medida",
        cell: ({ row }) => (
          <span className="text-foreground-muted">
            {UNIT_OF_MEASURE_LABELS[row.original.unitOfMeasure]}
          </span>
        ),
      },
      {
        accessorKey: "salePriceMinor",
        header: () => <span className="block text-right">Precio de venta</span>,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.salePriceMinor,
              currency: "USD",
            })}
          </span>
        ),
      },
      {
        accessorKey: "ivaRate",
        header: "Alícuota",
        cell: ({ row }) => {
          const rate = row.original.ivaRate;
          const variant =
            rate === "EXEMPT" ? "default" : rate === "REDUCED" ? "warning" : "primary";
          return <Badge variant={variant}>{IVA_RATE_SHORT_LABELS[rate]}</Badge>;
        },
      },
    ];

    if (canWrite) {
      base.push({
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => openEditDialog(row.original)}
              aria-label={`Editar ${row.original.sku}`}
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Editar</span>
            </Button>
          </div>
        ),
      });
    }

    return base;
  }, [canWrite, openEditDialog]);

  const errorMessage =
    productsQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(productsQuery.error.code)
      : productsQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="products-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="products-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Productos
          </h1>
          <p className="text-xs text-foreground-muted">
            Catálogo maestro de productos, precios de venta en USD (sin IVA) y alícuotas.
          </p>
        </div>

        {canWrite ? (
          <Button onClick={openCreateDialog}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nuevo producto</span>
          </Button>
        ) : null}
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="relative w-80">
          <Search
            className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-foreground-muted"
            aria-hidden="true"
          />
          <Input
            type="search"
            aria-label="Buscar productos"
            placeholder="Buscar por código o nombre..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-8"
          />
        </div>
        {productsQuery.data ? (
          <span className="text-xs text-foreground-muted tabular-nums">
            {productsQuery.data.items.length}{" "}
            {productsQuery.data.items.length === 1 ? "producto" : "productos"}
          </span>
        ) : null}
      </div>

      {errorMessage ? <Alert variant="destructive">{errorMessage}</Alert> : null}

      {productsQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando productos...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={productsQuery.data?.items ?? []}
          emptyMessage={
            search.trim().length > 0
              ? "No se encontraron productos para esa búsqueda."
              : "No hay productos registrados."
          }
        />
      )}

      {canWrite ? (
        <ProductFormDialog
          open={dialogOpen}
          onOpenChange={setDialogOpen}
          product={editingProduct}
        />
      ) : null}
    </section>
  );
}
