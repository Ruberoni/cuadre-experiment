import {
  type CurrentUser,
  IVA_RATE_PERCENT,
  type PartnerDto,
  type ProductDto,
  type SalesOrderDto,
  unitOfMeasureAllowsDecimals,
} from "@cuadre/contracts";
import {
  computeLineSubtotalMinor,
  divRoundHalfAwayFromZero,
  todayVenezuelaIsoDate,
} from "@cuadre/shared-kernel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { MoneyInput } from "@/components/ui/money-input";
import { canWriteSalesOrders } from "@/features/shell/navigation";
import {
  ApiRequestError,
  createSalesOrderApi,
  deleteSalesOrderApi,
  fetchPartners,
  fetchProducts,
  fetchSalesOrders,
  fetchStockBalances,
  issueSalesOrderApi,
  updateSalesOrderApi,
} from "@/lib/api";
import {
  formatDateEsVe,
  formatMinorEsVe,
  formatMoney,
  formatQuantityEsVe,
  formatRateStringEsVe,
  parseMoneyInputEsVe,
  parseQuantityInputEsVe,
} from "@/lib/format";
import {
  DOCUMENT_STATUS_LABELS,
  FIELD_VALIDATION_MESSAGES,
  getApiErrorMessage,
  IVA_RATE_SHORT_LABELS,
  UNIT_OF_MEASURE_LABELS,
} from "@/messages";

export type SalesOrdersScreenProps = {
  readonly user: CurrentUser;
};

type LineDraft = {
  readonly key: string;
  productId: string;
  quantity: string;
  unitPrice: string;
};

function makeEmptyLine(index: number): LineDraft {
  return { key: `so-line-${index}-${Date.now()}`, productId: "", quantity: "1", unitPrice: "" };
}

export function SalesOrdersScreen({ user }: SalesOrdersScreenProps) {
  const canWrite = canWriteSalesOrders(user.role);
  const queryClient = useQueryClient();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingSo, setEditingSo] = useState<SalesOrderDto | null>(null);
  const [viewingSo, setViewingSo] = useState<SalesOrderDto | null>(null);
  const [confirmIssueSo, setConfirmIssueSo] = useState<SalesOrderDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [customerId, setCustomerId] = useState("");
  const [documentDate, setDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([makeEmptyLine(0)]);
  const [formError, setFormError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["sales-orders"],
    queryFn: fetchSalesOrders,
  });

  const customersQuery = useQuery({
    queryKey: ["partners", "customer"],
    queryFn: () => fetchPartners({ type: "customer" }),
    enabled: canWrite,
  });

  const productsQuery = useQuery({
    queryKey: ["products", ""],
    queryFn: () => fetchProducts(),
    enabled: canWrite,
  });

  const stockBalancesQuery = useQuery({
    queryKey: ["stock-balances"],
    queryFn: fetchStockBalances,
    enabled: canWrite,
  });

  const productsById = useMemo(() => {
    const map = new Map<string, ProductDto>();
    for (const p of productsQuery.data?.items ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [productsQuery.data]);

  const onHandByProductId = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of stockBalancesQuery.data?.items ?? []) {
      map.set(b.productId, b.onHandMilli);
    }
    return map;
  }, [stockBalancesQuery.data]);

  const customers: readonly PartnerDto[] = customersQuery.data?.items ?? [];

  useEffect(() => {
    if (!editorOpen) return;
    setFormError(null);
    if (editingSo) {
      setCustomerId(editingSo.customerId);
      setDocumentDate(editingSo.documentDate);
      setNotes(editingSo.notes ?? "");
      setLines(
        editingSo.lines.map((l, idx) => ({
          key: `edit-${l.id}-${idx}`,
          productId: l.productId,
          quantity: formatQuantityEsVe(
            l.quantityMilli,
            unitOfMeasureAllowsDecimals(l.unitOfMeasure),
          ),
          unitPrice: formatMinorEsVe(l.unitPriceUsdMinor),
        })),
      );
    } else {
      setCustomerId(customers[0]?.id ?? "");
      setDocumentDate(todayVenezuelaIsoDate());
      setNotes("");
      setLines([makeEmptyLine(0)]);
    }
  }, [editorOpen, editingSo, customers]);

  const liveTotals = useMemo(() => {
    let baseGeneral = 0n;
    let baseReduced = 0n;
    let baseExempt = 0n;

    for (const line of lines) {
      const product = productsById.get(line.productId);
      if (!product) continue;
      const qtyRes = parseQuantityInputEsVe(
        line.quantity,
        unitOfMeasureAllowsDecimals(product.unitOfMeasure),
      );
      const priceRes = parseMoneyInputEsVe(line.unitPrice, "USD");
      if (!qtyRes.ok || !priceRes.ok || priceRes.value.amountMinor <= 0) continue;

      const sub = computeLineSubtotalMinor(
        BigInt(priceRes.value.amountMinor),
        BigInt(qtyRes.value),
      );
      if (product.ivaRate === "GENERAL") baseGeneral += sub;
      else if (product.ivaRate === "REDUCED") baseReduced += sub;
      else baseExempt += sub;
    }

    const ivaGeneral = divRoundHalfAwayFromZero(
      baseGeneral * BigInt(IVA_RATE_PERCENT.GENERAL),
      100n,
    );
    const ivaReduced = divRoundHalfAwayFromZero(
      baseReduced * BigInt(IVA_RATE_PERCENT.REDUCED),
      100n,
    );
    const subtotal = baseGeneral + baseReduced + baseExempt;
    const ivaTotal = ivaGeneral + ivaReduced;
    return {
      subtotalMinor: Number(subtotal),
      ivaTotalMinor: Number(ivaTotal),
      totalMinor: Number(subtotal + ivaTotal),
    };
  }, [lines, productsById]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!customerId) throw new Error(FIELD_VALIDATION_MESSAGES.customerRequired);
      if (!documentDate) throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      if (lines.length === 0) throw new Error(FIELD_VALIDATION_MESSAGES.linesRequired);

      const parsedLines = lines.map((line) => {
        const product = productsById.get(line.productId);
        if (!product) throw new Error(FIELD_VALIDATION_MESSAGES.productRequired);
        const allowDecimals = unitOfMeasureAllowsDecimals(product.unitOfMeasure);
        const qtyRes = parseQuantityInputEsVe(line.quantity, allowDecimals);
        if (!qtyRes.ok) {
          throw new Error(
            qtyRes.error === "DECIMALS_NOT_ALLOWED"
              ? `${product.sku}: ${FIELD_VALIDATION_MESSAGES.quantityIntegerOnly}`
              : `${product.sku}: ${FIELD_VALIDATION_MESSAGES.quantityInvalid}`,
          );
        }
        const priceRes = parseMoneyInputEsVe(line.unitPrice, "USD");
        if (!priceRes.ok || priceRes.value.amountMinor <= 0) {
          throw new Error(`${product.sku}: ${FIELD_VALIDATION_MESSAGES.unitPriceInvalid}`);
        }
        return {
          productId: product.id,
          quantityMilli: qtyRes.value,
          unitPriceUsdMinor: priceRes.value.amountMinor,
        };
      });

      const payload = {
        customerId,
        documentDate,
        notes: notes.trim() || null,
        lines: parsedLines,
      };

      if (editingSo) {
        return updateSalesOrderApi(editingSo.id, payload);
      }
      return createSalesOrderApi(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      setEditorOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError) {
        setFormError(getApiErrorMessage(err.code));
      } else if (err instanceof Error) {
        setFormError(err.message);
      } else {
        setFormError(getApiErrorMessage("UNKNOWN_ERROR"));
      }
    },
  });

  const issueMutation = useMutation({
    mutationFn: (id: string) => issueSalesOrderApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      setConfirmIssueSo(null);
      setActionError(null);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR");
      setActionError(msg);
      setConfirmIssueSo(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteSalesOrderApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      setActionError(null);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR");
      setActionError(msg);
    },
  });

  const handleOpenCreate = useCallback(() => {
    setEditingSo(null);
    setEditorOpen(true);
  }, []);

  const handleOpenEdit = useCallback((so: SalesOrderDto) => {
    setEditingSo(so);
    setEditorOpen(true);
  }, []);

  const handleProductChange = (idx: number, nextProductId: string) => {
    const prod = productsById.get(nextProductId);
    setLines((prev) =>
      prev.map((item, i) =>
        i === idx
          ? {
              ...item,
              productId: nextProductId,
              unitPrice: prod ? formatMinorEsVe(prod.salePriceMinor) : item.unitPrice,
            }
          : item,
      ),
    );
  };

  const columns = useMemo<ColumnDef<SalesOrderDto, unknown>[]>(
    () => [
      {
        accessorKey: "orderNumber",
        header: "Pedido",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs font-medium text-foreground">
            {row.original.orderNumber}
          </span>
        ),
      },
      {
        accessorKey: "customerLegalName",
        header: "Cliente",
        cell: ({ row }) => (
          <div className="max-w-44 leading-tight">
            <div
              className="truncate text-xs font-medium text-foreground"
              title={row.original.customerLegalName}
            >
              {row.original.customerLegalName}
            </div>
            <div className="whitespace-nowrap font-mono text-xs text-foreground-muted">
              {row.original.customerRif}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "documentDate",
        header: "Fecha",
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums text-foreground">
            {formatDateEsVe(row.original.documentDate)}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Estado",
        cell: ({ row }) => (
          <div className="flex items-center gap-1.5">
            <Badge variant={row.original.status === "ISSUED" ? "success" : "default"}>
              {DOCUMENT_STATUS_LABELS[row.original.status]}
            </Badge>
            {row.original.invoicedByInvoiceId ? <Badge variant="primary">Facturado</Badge> : null}
          </div>
        ),
      },
      {
        accessorKey: "subtotalUsdMinor",
        header: () => <span className="block whitespace-nowrap text-right">Subtotal ($)</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums text-foreground">
            {formatMoney({ amountMinor: row.original.subtotalUsdMinor, currency: "USD" })}
          </span>
        ),
      },
      {
        accessorKey: "ivaTotalUsdMinor",
        header: () => <span className="block whitespace-nowrap text-right">IVA ($)</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums text-foreground-muted">
            {formatMoney({ amountMinor: row.original.ivaTotalUsdMinor, currency: "USD" })}
          </span>
        ),
      },
      {
        accessorKey: "totalUsdMinor",
        header: () => <span className="block whitespace-nowrap text-right">Total ($)</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-medium tabular-nums text-foreground">
            {formatMoney({ amountMinor: row.original.totalUsdMinor, currency: "USD" })}
          </span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => {
          const so = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewingSo(so)}
                aria-label={`Ver ${so.orderNumber}`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              {canWrite && so.status === "DRAFT" ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenEdit(so)}
                    aria-label={`Editar ${so.orderNumber}`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmIssueSo(so)}
                    aria-label={`Emitir ${so.orderNumber}`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Emitir</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteMutation.mutate(so.id)}
                    aria-label={`Eliminar ${so.orderNumber}`}
                    disabled={deleteMutation.isPending}
                  >
                    <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                  </Button>
                </>
              ) : null}
            </div>
          );
        },
      },
    ],
    [canWrite, deleteMutation, handleOpenEdit],
  );

  const loadError =
    ordersQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(ordersQuery.error.code)
      : ordersQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="sales-orders-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="sales-orders-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Pedidos
          </h1>
          <p className="text-xs text-foreground-muted">
            Pedidos de clientes en USD. El precio unitario parte del precio de venta del producto y
            es editable por línea; la moneda de facturación se elige en la factura.
          </p>
        </div>

        {canWrite ? (
          <Button onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nuevo pedido</span>
          </Button>
        ) : null}
      </div>

      {actionError ? <Alert variant="destructive">{actionError}</Alert> : null}
      {loadError ? <Alert variant="destructive">{loadError}</Alert> : null}

      {ordersQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando pedidos...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={ordersQuery.data?.items ?? []}
          emptyMessage="No hay pedidos registrados."
        />
      )}

      {/* Create / Edit Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {editingSo ? `Editar pedido ${editingSo.orderNumber}` : "Nuevo pedido"}
            </DialogTitle>
            <DialogDescription>
              Todos los pedidos se expresan en USD ($). El IVA se calcula sobre la base imponible de
              cada alícuota.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveMutation.mutate();
            }}
            className="space-y-4"
          >
            {formError ? <Alert variant="destructive">{formError}</Alert> : null}

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="so-customer">Cliente</Label>
                <select
                  id="so-customer"
                  value={customerId}
                  onChange={(e) => setCustomerId(e.target.value)}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Selecciona un cliente...</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.legalName} ({c.rif})
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="so-date">Fecha</Label>
                <Input
                  id="so-date"
                  type="date"
                  value={documentDate}
                  max={todayVenezuelaIsoDate()}
                  onChange={(e) => setDocumentDate(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-foreground">Líneas del pedido (USD)</span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setLines((prev) => [...prev, makeEmptyLine(prev.length)])}
                >
                  <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Agregar línea</span>
                </Button>
              </div>

              <div className="space-y-2 rounded-sm border border-border bg-surface-muted p-2.5">
                {lines.map((line, idx) => {
                  const selectedProd = productsById.get(line.productId);
                  return (
                    <div key={line.key} className="grid grid-cols-12 items-end gap-2">
                      <div className="col-span-6 space-y-1">
                        <Label htmlFor={`so-line-product-${idx}`}>Producto</Label>
                        <select
                          id={`so-line-product-${idx}`}
                          value={line.productId}
                          onChange={(e) => handleProductChange(idx, e.target.value)}
                          className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <option value="">Selecciona un producto...</option>
                          {(productsQuery.data?.items ?? []).map((p) => {
                            const onHand = onHandByProductId.get(p.id) ?? 0;
                            const qtyLabel = formatQuantityEsVe(
                              onHand,
                              unitOfMeasureAllowsDecimals(p.unitOfMeasure),
                            );
                            return (
                              <option key={p.id} value={p.id}>
                                {p.sku} — {p.name} ({UNIT_OF_MEASURE_LABELS[p.unitOfMeasure]},
                                Existencia: {qtyLabel})
                              </option>
                            );
                          })}
                        </select>
                      </div>

                      <div className="col-span-2 space-y-1">
                        <Label htmlFor={`so-line-qty-${idx}`}>Cantidad</Label>
                        <Input
                          id={`so-line-qty-${idx}`}
                          value={line.quantity}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, quantity: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder={
                            selectedProd && unitOfMeasureAllowsDecimals(selectedProd.unitOfMeasure)
                              ? "1,500"
                              : "1"
                          }
                        />
                      </div>

                      <div className="col-span-3 space-y-1">
                        <Label htmlFor={`so-line-price-${idx}`}>Precio unit. ($)</Label>
                        <MoneyInput
                          id={`so-line-price-${idx}`}
                          currency="USD"
                          value={line.unitPrice}
                          onChange={(e) =>
                            setLines((prev) =>
                              prev.map((item, i) =>
                                i === idx ? { ...item, unitPrice: e.target.value } : item,
                              ),
                            )
                          }
                          placeholder="0,00"
                        />
                      </div>

                      <div className="col-span-1 flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={lines.length <= 1}
                          onClick={() => setLines((prev) => prev.filter((_, i) => i !== idx))}
                          aria-label={`Quitar línea ${idx + 1}`}
                        >
                          <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="col-span-2 space-y-1">
                <Label htmlFor="so-notes">Notas (opcional)</Label>
                <Input
                  id="so-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  maxLength={500}
                />
              </div>

              <div className="rounded-sm border border-border bg-surface-muted p-2.5 text-xs">
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Subtotal:</span>
                  <span className="tabular-nums font-medium">
                    {formatMoney({ amountMinor: liveTotals.subtotalMinor, currency: "USD" })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">IVA:</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: liveTotals.ivaTotalMinor, currency: "USD" })}
                  </span>
                </div>
                <div className="mt-1 flex justify-between border-t border-border pt-1 font-semibold">
                  <span>Total:</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: liveTotals.totalMinor, currency: "USD" })}
                  </span>
                </div>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setEditorOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveMutation.isPending}>
                {saveMutation.isPending ? "Guardando..." : "Guardar borrador"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* View Details Dialog */}
      <Dialog open={Boolean(viewingSo)} onOpenChange={(open) => !open && setViewingSo(null)}>
        <DialogContent className="max-w-2xl">
          {viewingSo ? (
            <>
              <DialogHeader>
                <DialogTitle>Pedido {viewingSo.orderNumber}</DialogTitle>
                <DialogDescription>
                  {viewingSo.customerLegalName} ({viewingSo.customerRif}) — Fecha:{" "}
                  {formatDateEsVe(viewingSo.documentDate)}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-3 text-xs">
                <div className="flex items-center gap-3">
                  <Badge variant={viewingSo.status === "ISSUED" ? "success" : "default"}>
                    {DOCUMENT_STATUS_LABELS[viewingSo.status]}
                  </Badge>
                  {viewingSo.frozenRate ? (
                    <span className="text-foreground-muted">
                      Tasa BCV (congelada): Bs. {formatRateStringEsVe(viewingSo.frozenRate)} (
                      {viewingSo.frozenRateDate ? formatDateEsVe(viewingSo.frozenRateDate) : ""})
                    </span>
                  ) : null}
                </div>

                <div className="overflow-hidden rounded-sm border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-surface-muted text-foreground-muted">
                      <tr>
                        <th className="px-2.5 py-1.5">Producto</th>
                        <th className="px-2.5 py-1.5">Alícuota</th>
                        <th className="px-2.5 py-1.5 text-right">Cantidad</th>
                        <th className="px-2.5 py-1.5 text-right">Precio unit. ($)</th>
                        <th className="px-2.5 py-1.5 text-right">Subtotal ($)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {viewingSo.lines.map((l) => (
                        <tr key={l.id} className="border-t border-border">
                          <td className="px-2.5 py-1.5">
                            <span className="font-mono">{l.productSku}</span> — {l.productName}
                          </td>
                          <td className="px-2.5 py-1.5">{IVA_RATE_SHORT_LABELS[l.ivaRate]}</td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums">
                            {formatQuantityEsVe(
                              l.quantityMilli,
                              unitOfMeasureAllowsDecimals(l.unitOfMeasure),
                            )}
                          </td>
                          <td className="px-2.5 py-1.5 text-right tabular-nums">
                            {formatMoney({ amountMinor: l.unitPriceUsdMinor, currency: "USD" })}
                          </td>
                          <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                            {formatMoney({ amountMinor: l.lineSubtotalUsdMinor, currency: "USD" })}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="ml-auto w-64 space-y-1 rounded-sm border border-border bg-surface-muted p-2.5">
                  <div className="flex justify-between">
                    <span className="text-foreground-muted">Subtotal:</span>
                    <span className="tabular-nums">
                      {formatMoney({ amountMinor: viewingSo.subtotalUsdMinor, currency: "USD" })}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-foreground-muted">IVA:</span>
                    <span className="tabular-nums">
                      {formatMoney({ amountMinor: viewingSo.ivaTotalUsdMinor, currency: "USD" })}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 font-semibold">
                    <span>Total:</span>
                    <span className="tabular-nums">
                      {formatMoney({ amountMinor: viewingSo.totalUsdMinor, currency: "USD" })}
                    </span>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingSo(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Confirm Issue Dialog */}
      <Dialog
        open={Boolean(confirmIssueSo)}
        onOpenChange={(open) => !open && setConfirmIssueSo(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emitir pedido {confirmIssueSo?.orderNumber}</DialogTitle>
            <DialogDescription>
              Al emitir el pedido, quedará inmutable, congelará la tasa BCV vigente para su fecha y
              podrá facturarse (1:1).
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmIssueSo(null)}>
              Cancelar
            </Button>
            <Button
              disabled={issueMutation.isPending}
              onClick={() => confirmIssueSo && issueMutation.mutate(confirmIssueSo.id)}
            >
              {issueMutation.isPending ? "Emitiendo..." : "Emitir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
