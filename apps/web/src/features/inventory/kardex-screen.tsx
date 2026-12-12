import {
  type ProductDto,
  type StockMovementDto,
  unitOfMeasureAllowsDecimals,
} from "@cuadre/contracts";
import { useQuery } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { Label } from "@/components/ui/label";
import { ApiRequestError, fetchProductKardex, fetchProducts, fetchStockBalances } from "@/lib/api";
import { formatDateEsVe, formatMoney, formatQuantityEsVe } from "@/lib/format";
import {
  getApiErrorMessage,
  STOCK_MOVEMENT_DIRECTION_LABELS,
  UNIT_OF_MEASURE_LABELS,
} from "@/messages";

export function KardexScreen() {
  const [selectedProductId, setSelectedProductId] = useState("");

  const productsQuery = useQuery({
    queryKey: ["products", ""],
    queryFn: () => fetchProducts(),
  });

  const balancesQuery = useQuery({
    queryKey: ["stock-balances"],
    queryFn: fetchStockBalances,
  });

  const products: readonly ProductDto[] = productsQuery.data?.items ?? [];

  useEffect(() => {
    if (!selectedProductId && products.length > 0) {
      setSelectedProductId(products[0]?.id ?? "");
    }
  }, [selectedProductId, products]);

  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) ?? null,
    [products, selectedProductId],
  );

  const balancesByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of balancesQuery.data?.items ?? []) {
      map.set(b.productId, b.onHandMilli);
    }
    return map;
  }, [balancesQuery.data]);

  const kardexQuery = useQuery({
    queryKey: ["kardex", selectedProductId],
    queryFn: () => fetchProductKardex(selectedProductId),
    enabled: Boolean(selectedProductId),
  });

  const allowDecimals = selectedProduct
    ? unitOfMeasureAllowsDecimals(selectedProduct.unitOfMeasure)
    : false;

  const columns = useMemo<ColumnDef<StockMovementDto, unknown>[]>(
    () => [
      {
        accessorKey: "movementDate",
        header: "Fecha",
        cell: ({ row }) => (
          <span className="tabular-nums text-foreground">
            {formatDateEsVe(row.original.movementDate)}
          </span>
        ),
      },
      {
        accessorKey: "sourceReference",
        header: "Referencia",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-foreground">
            {row.original.sourceReference}
          </span>
        ),
      },
      {
        accessorKey: "direction",
        header: "Movimiento",
        cell: ({ row }) => (
          <Badge variant={row.original.direction === "INBOUND" ? "success" : "warning"}>
            {STOCK_MOVEMENT_DIRECTION_LABELS[row.original.direction]}
          </Badge>
        ),
      },
      {
        accessorKey: "quantityMilli",
        header: () => <span className="block text-right">Cantidad</span>,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums text-foreground">
            {formatQuantityEsVe(row.original.quantityMilli, allowDecimals)}
          </span>
        ),
      },
      {
        accessorKey: "unitCostUsdMinor",
        header: () => <span className="block text-right">Costo unit. ($)</span>,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-foreground">
            {formatMoney({ amountMinor: row.original.unitCostUsdMinor, currency: "USD" })}
          </span>
        ),
      },
      {
        accessorKey: "totalCostUsdMinor",
        header: () => <span className="block text-right">Valor mov. ($)</span>,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-foreground">
            {formatMoney({ amountMinor: row.original.totalCostUsdMinor, currency: "USD" })}
          </span>
        ),
      },
      {
        accessorKey: "balanceQuantityMilli",
        header: () => <span className="block text-right">Existencia</span>,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums text-foreground">
            {formatQuantityEsVe(row.original.balanceQuantityMilli, allowDecimals)}
          </span>
        ),
      },
      {
        accessorKey: "balanceAverageCostUsdMinor",
        header: () => <span className="block text-right">Costo promedio ($)</span>,
        cell: ({ row }) => (
          <span className="block text-right font-medium tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.balanceAverageCostUsdMinor,
              currency: "USD",
            })}
          </span>
        ),
      },
      {
        accessorKey: "balanceValueUsdMinor",
        header: () => <span className="block text-right">Valor saldo ($)</span>,
        cell: ({ row }) => (
          <span className="block text-right tabular-nums text-foreground-muted">
            {formatMoney({ amountMinor: row.original.balanceValueUsdMinor, currency: "USD" })}
          </span>
        ),
      },
    ],
    [allowDecimals],
  );

  const firstError = kardexQuery.error ?? productsQuery.error ?? balancesQuery.error;
  const errorMessage =
    firstError instanceof ApiRequestError
      ? getApiErrorMessage(firstError.code)
      : firstError
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  const balance = kardexQuery.data?.balance;

  return (
    <section aria-labelledby="kardex-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 id="kardex-heading" className="text-xl font-semibold tracking-tight text-foreground">
            Kardex
          </h1>
          <p className="text-xs text-foreground-muted">
            Movimientos de inventario y costo promedio ponderado en USD (sin IVA) por producto.
          </p>
        </div>

        <div className="w-[28rem] space-y-1">
          <Label htmlFor="kardex-product-select">Producto</Label>
          <select
            id="kardex-product-select"
            value={selectedProductId}
            onChange={(e) => setSelectedProductId(e.target.value)}
            disabled={products.length === 0}
            className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-70"
          >
            {products.length === 0 ? (
              <option value="">No hay productos registrados</option>
            ) : (
              products.map((p) => {
                const onHand = balancesByProductId.get(p.id) ?? 0;
                return (
                  <option key={p.id} value={p.id}>
                    {p.sku} — {p.name} (Existencia:{" "}
                    {formatQuantityEsVe(onHand, unitOfMeasureAllowsDecimals(p.unitOfMeasure))})
                  </option>
                );
              })
            )}
          </select>
        </div>
      </div>

      {selectedProduct && balance ? (
        <div className="grid grid-cols-3 gap-4">
          <Card>
            <CardHeader className="pb-1">
              <h2 className="text-xs font-medium text-foreground-muted">Existencia</h2>
            </CardHeader>
            <CardContent>
              <div
                data-testid="kardex-on-hand"
                className="text-xl font-semibold tabular-nums text-foreground"
              >
                {formatQuantityEsVe(balance.onHandMilli, allowDecimals)}{" "}
                <span className="text-xs font-normal text-foreground-muted">
                  {UNIT_OF_MEASURE_LABELS[selectedProduct.unitOfMeasure]}
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <h2 className="text-xs font-medium text-foreground-muted">
                Costo promedio (sin IVA)
              </h2>
            </CardHeader>
            <CardContent>
              <div
                data-testid="kardex-average-cost"
                className="text-xl font-semibold tabular-nums text-foreground"
              >
                {formatMoney({ amountMinor: balance.averageCostUsdMinor, currency: "USD" })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <h2 className="text-xs font-medium text-foreground-muted">Valor total en almacén</h2>
            </CardHeader>
            <CardContent>
              <div
                data-testid="kardex-total-value"
                className="text-xl font-semibold tabular-nums text-foreground"
              >
                {formatMoney({ amountMinor: balance.totalValueUsdMinor, currency: "USD" })}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {errorMessage ? <Alert variant="destructive">{errorMessage}</Alert> : null}

      {productsQuery.isLoading || kardexQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando movimientos de inventario...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={kardexQuery.data?.movements ?? []}
          emptyMessage={
            products.length === 0
              ? "No hay productos registrados para consultar el Kardex."
              : "No hay movimientos de inventario registrados para este producto."
          }
        />
      )}
    </section>
  );
}
