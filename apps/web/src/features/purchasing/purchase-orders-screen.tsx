import {
  type CurrentUser,
  type DocumentCurrency,
  IVA_RATE_PERCENT,
  type PartnerDto,
  type ProductDto,
  type PurchaseOrderDto,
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
import { canWritePurchaseOrders } from "@/features/shell/navigation";
import {
  ApiRequestError,
  createPurchaseOrderApi,
  deletePurchaseOrderApi,
  fetchPartners,
  fetchProducts,
  fetchPurchaseOrders,
  issuePurchaseOrderApi,
  updatePurchaseOrderApi,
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

export type PurchaseOrdersScreenProps = {
  readonly user: CurrentUser;
};

type LineDraft = {
  readonly key: string;
  productId: string;
  quantity: string;
  unitCost: string;
};

function makeEmptyLine(index: number): LineDraft {
  return { key: `line-${index}-${Date.now()}`, productId: "", quantity: "1", unitCost: "" };
}

export function PurchaseOrdersScreen({ user }: PurchaseOrdersScreenProps) {
  const canWrite = canWritePurchaseOrders(user.role);
  const queryClient = useQueryClient();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingPo, setEditingPo] = useState<PurchaseOrderDto | null>(null);
  const [viewingPo, setViewingPo] = useState<PurchaseOrderDto | null>(null);
  const [confirmIssuePo, setConfirmIssuePo] = useState<PurchaseOrderDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [supplierId, setSupplierId] = useState("");
  const [currency, setCurrency] = useState<DocumentCurrency>("USD");
  const [documentDate, setDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<LineDraft[]>([makeEmptyLine(0)]);
  const [formError, setFormError] = useState<string | null>(null);

  const ordersQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: fetchPurchaseOrders,
  });

  const suppliersQuery = useQuery({
    queryKey: ["partners", "supplier"],
    queryFn: () => fetchPartners({ type: "supplier" }),
    enabled: canWrite,
  });

  const productsQuery = useQuery({
    queryKey: ["products", ""],
    queryFn: () => fetchProducts(),
    enabled: canWrite,
  });

  const productsById = useMemo(() => {
    const map = new Map<string, ProductDto>();
    for (const p of productsQuery.data?.items ?? []) {
      map.set(p.id, p);
    }
    return map;
  }, [productsQuery.data]);

  const suppliers: readonly PartnerDto[] = suppliersQuery.data?.items ?? [];

  useEffect(() => {
    if (!editorOpen) return;
    setFormError(null);
    if (editingPo) {
      setSupplierId(editingPo.supplierId);
      setCurrency(editingPo.currency);
      setDocumentDate(editingPo.documentDate);
      setNotes(editingPo.notes ?? "");
      setLines(
        editingPo.lines.map((l, idx) => ({
          key: `edit-${l.id}-${idx}`,
          productId: l.productId,
          quantity: formatQuantityEsVe(
            l.quantityMilli,
            unitOfMeasureAllowsDecimals(l.unitOfMeasure),
          ),
          unitCost: formatMinorEsVe(l.unitCostMinor),
        })),
      );
    } else {
      setSupplierId(suppliers[0]?.id ?? "");
      setCurrency("USD");
      setDocumentDate(todayVenezuelaIsoDate());
      setNotes("");
      setLines([makeEmptyLine(0)]);
    }
  }, [editorOpen, editingPo, suppliers]);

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
      const costRes = parseMoneyInputEsVe(line.unitCost, currency);
      if (!qtyRes.ok || !costRes.ok || costRes.value.amountMinor <= 0) continue;

      const sub = computeLineSubtotalMinor(BigInt(costRes.value.amountMinor), BigInt(qtyRes.value));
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
  }, [lines, productsById, currency]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!supplierId) throw new Error(FIELD_VALIDATION_MESSAGES.supplierRequired);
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
        const costRes = parseMoneyInputEsVe(line.unitCost, currency);
        if (!costRes.ok || costRes.value.amountMinor <= 0) {
          throw new Error(`${product.sku}: ${FIELD_VALIDATION_MESSAGES.costInvalid}`);
        }
        return {
          productId: product.id,
          quantityMilli: qtyRes.value,
          unitCostMinor: costRes.value.amountMinor,
        };
      });

      const payload = {
        supplierId,
        currency,
        documentDate,
        notes: notes.trim() || null,
        lines: parsedLines,
      };

      if (editingPo) {
        return updatePurchaseOrderApi(editingPo.id, payload);
      }
      return createPurchaseOrderApi(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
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
    mutationFn: (id: string) => issuePurchaseOrderApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      setConfirmIssuePo(null);
      setActionError(null);
    },
    onError: (err) => {
      setConfirmIssuePo(null);
      setActionError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR"),
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deletePurchaseOrderApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      setActionError(null);
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR"),
      );
    },
  });

  const openEdit = useCallback((po: PurchaseOrderDto) => {
    setEditingPo(po);
    setEditorOpen(true);
  }, []);

  const columns = useMemo<ColumnDef<PurchaseOrderDto, unknown>[]>(
    () => [
      {
        accessorKey: "orderNumber",
        header: "N.º",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs font-medium text-foreground">
            {row.original.orderNumber}
          </span>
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
        accessorKey: "supplierLegalName",
        header: "Proveedor",
        cell: ({ row }) => (
          <div className="max-w-44 leading-tight">
            <div
              className="truncate text-xs font-medium text-foreground"
              title={row.original.supplierLegalName}
            >
              {row.original.supplierLegalName}
            </div>
            <div className="whitespace-nowrap font-mono text-xs text-foreground-muted">
              {row.original.supplierRif}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "currency",
        header: "Moneda",
        cell: ({ row }) => <Badge variant="default">{row.original.currency}</Badge>,
      },
      {
        accessorKey: "totalMinor",
        header: () => <span className="block text-right">Total</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-medium tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.totalMinor,
              currency: row.original.currency,
            })}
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
            {row.original.closedByGoodsReceiptId ? <Badge variant="primary">Recibida</Badge> : null}
          </div>
        ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => {
          const po = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewingPo(po)}
                aria-label={`Ver ${po.orderNumber}`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ver</span>
              </Button>
              {canWrite && po.status === "DRAFT" ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => openEdit(po)}
                    aria-label={`Editar ${po.orderNumber}`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Editar</span>
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmIssuePo(po)}
                    aria-label={`Emitir ${po.orderNumber}`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Emitir</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteMutation.mutate(po.id)}
                    aria-label={`Eliminar ${po.orderNumber}`}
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
    [canWrite, deleteMutation, openEdit],
  );

  const loadError =
    ordersQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(ordersQuery.error.code)
      : ordersQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="purchase-orders-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="purchase-orders-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Órdenes de compra
          </h1>
          <p className="text-xs text-foreground-muted">
            Solicitudes a proveedores. Al emitir se congela la tasa BCV y la orden pasa a ser
            inmutable.
          </p>
        </div>

        {canWrite ? (
          <Button
            onClick={() => {
              setEditingPo(null);
              setEditorOpen(true);
            }}
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nueva orden de compra</span>
          </Button>
        ) : null}
      </div>

      {actionError ? <Alert variant="destructive">{actionError}</Alert> : null}
      {loadError ? <Alert variant="destructive">{loadError}</Alert> : null}

      {ordersQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando órdenes de compra...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={ordersQuery.data?.items ?? []}
          emptyMessage="No hay órdenes de compra registradas."
        />
      )}

      {/* Editor Dialog */}
      {canWrite ? (
        <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>
                {editingPo ? `Editar ${editingPo.orderNumber}` : "Nueva orden de compra"}
              </DialogTitle>
              <DialogDescription>
                Los costos unitarios se ingresan sin IVA. El IVA se calcula sobre la base imponible
                de cada alícuota.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFormError(null);
                saveMutation.mutate();
              }}
              className="space-y-4"
            >
              {formError ? <Alert variant="destructive">{formError}</Alert> : null}

              <div className="grid grid-cols-12 gap-3">
                <div className="col-span-6 space-y-1">
                  <Label htmlFor="po-supplier">Proveedor</Label>
                  <select
                    id="po-supplier"
                    value={supplierId}
                    onChange={(e) => setSupplierId(e.target.value)}
                    className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    required
                  >
                    <option value="">Selecciona un proveedor...</option>
                    {suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.legalName} ({s.rif})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="col-span-3 space-y-1">
                  <Label htmlFor="po-currency">Moneda del documento</Label>
                  <select
                    id="po-currency"
                    value={currency}
                    onChange={(e) => setCurrency(e.target.value as DocumentCurrency)}
                    className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <option value="USD">USD ($)</option>
                    <option value="VES">VES (Bs.)</option>
                  </select>
                </div>

                <div className="col-span-3 space-y-1">
                  <Label htmlFor="po-date">Fecha</Label>
                  <Input
                    id="po-date"
                    type="date"
                    value={documentDate}
                    max={todayVenezuelaIsoDate()}
                    onChange={(e) => setDocumentDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-foreground">Líneas de la orden</span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setLines((prev) => [...prev, makeEmptyLine(prev.length)])}
                  >
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Agregar línea</span>
                  </Button>
                </div>

                <div className="space-y-2 rounded-sm border border-border bg-surface-muted p-2">
                  {lines.map((line, idx) => {
                    const product = productsById.get(line.productId);
                    return (
                      <div
                        key={line.key}
                        className="grid grid-cols-12 items-end gap-2 rounded-sm bg-surface p-2"
                      >
                        <div className="col-span-5 space-y-1">
                          <Label htmlFor={`po-line-product-${idx}`}>Producto</Label>
                          <select
                            id={`po-line-product-${idx}`}
                            value={line.productId}
                            onChange={(e) => {
                              const nextId = e.target.value;
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, productId: nextId } : l)),
                              );
                            }}
                            className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2 text-xs text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                            required
                          >
                            <option value="">Selecciona producto...</option>
                            {(productsQuery.data?.items ?? []).map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.sku} — {p.name} ({UNIT_OF_MEASURE_LABELS[p.unitOfMeasure]})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-3 space-y-1">
                          <Label htmlFor={`po-line-qty-${idx}`}>
                            Cantidad{" "}
                            {product ? `(${UNIT_OF_MEASURE_LABELS[product.unitOfMeasure]})` : ""}
                          </Label>
                          <Input
                            id={`po-line-qty-${idx}`}
                            value={line.quantity}
                            onChange={(e) => {
                              const val = e.target.value;
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, quantity: val } : l)),
                              );
                            }}
                            className="text-right tabular-nums"
                            placeholder="10"
                            required
                          />
                        </div>

                        <div className="col-span-3 space-y-1">
                          <Label htmlFor={`po-line-cost-${idx}`}>Costo unit. (sin IVA)</Label>
                          <MoneyInput
                            id={`po-line-cost-${idx}`}
                            currency={currency}
                            value={line.unitCost}
                            onChange={(e) => {
                              const val = e.target.value;
                              setLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l)),
                              );
                            }}
                            placeholder="5,00"
                            required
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

              <div className="flex items-start justify-between gap-4 border-t border-border pt-3">
                <div className="flex-1 space-y-1">
                  <Label htmlFor="po-notes">Notas (opcional)</Label>
                  <Input
                    id="po-notes"
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="Condiciones de entrega o referencia..."
                  />
                </div>

                <div className="w-64 space-y-1 text-right text-xs tabular-nums">
                  <div className="flex justify-between text-foreground-muted">
                    <span>Subtotal (sin IVA):</span>
                    <span>{formatMoney({ amountMinor: liveTotals.subtotalMinor, currency })}</span>
                  </div>
                  <div className="flex justify-between text-foreground-muted">
                    <span>IVA:</span>
                    <span>{formatMoney({ amountMinor: liveTotals.ivaTotalMinor, currency })}</span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 text-sm font-semibold text-foreground">
                    <span>Total:</span>
                    <span>{formatMoney({ amountMinor: liveTotals.totalMinor, currency })}</span>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setEditorOpen(false)}
                  disabled={saveMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending ? "Guardando..." : "Guardar borrador"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Detail Dialog */}
      <Dialog open={Boolean(viewingPo)} onOpenChange={(o) => !o && setViewingPo(null)}>
        <DialogContent className="max-w-3xl">
          {viewingPo ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>Orden de compra {viewingPo.orderNumber}</span>
                  <Badge variant={viewingPo.status === "ISSUED" ? "success" : "default"}>
                    {DOCUMENT_STATUS_LABELS[viewingPo.status]}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {viewingPo.supplierLegalName} ({viewingPo.supplierRif}) · Fecha{" "}
                  {formatDateEsVe(viewingPo.documentDate)}
                </DialogDescription>
              </DialogHeader>

              {viewingPo.frozenRate ? (
                <div className="rounded-sm border border-border bg-surface-muted px-3 py-2 text-xs">
                  <span className="font-medium text-foreground">Tasa BCV (congelada): </span>
                  <span className="font-mono tabular-nums">
                    Bs. {formatRateStringEsVe(viewingPo.frozenRate)}
                  </span>
                  {viewingPo.frozenRateDate ? (
                    <span className="text-foreground-muted">
                      {" "}
                      (vigencia {formatDateEsVe(viewingPo.frozenRateDate)})
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="overflow-x-auto rounded-sm border border-border">
                <table className="w-full text-xs">
                  <thead className="border-b border-border bg-surface-muted text-foreground-muted">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left font-medium">Producto</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Cantidad</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Costo unit.</th>
                      <th className="px-2.5 py-1.5 text-left font-medium">Alícuota</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {viewingPo.lines.map((line) => (
                      <tr key={line.id}>
                        <td className="px-2.5 py-1.5">
                          <span className="font-mono font-medium">{line.productSku}</span> —{" "}
                          {line.productName}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {formatQuantityEsVe(
                            line.quantityMilli,
                            unitOfMeasureAllowsDecimals(line.unitOfMeasure),
                          )}{" "}
                          {UNIT_OF_MEASURE_LABELS[line.unitOfMeasure]}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {formatMoney({
                            amountMinor: line.unitCostMinor,
                            currency: viewingPo.currency,
                          })}
                        </td>
                        <td className="px-2.5 py-1.5">{IVA_RATE_SHORT_LABELS[line.ivaRate]}</td>
                        <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                          {formatMoney({
                            amountMinor: line.lineSubtotalMinor,
                            currency: viewingPo.currency,
                          })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex justify-end">
                <div className="w-64 space-y-1 text-right text-xs tabular-nums">
                  <div className="flex justify-between text-foreground-muted">
                    <span>Subtotal (sin IVA):</span>
                    <span>
                      {formatMoney({
                        amountMinor: viewingPo.subtotalMinor,
                        currency: viewingPo.currency,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-foreground-muted">
                    <span>IVA:</span>
                    <span>
                      {formatMoney({
                        amountMinor: viewingPo.ivaTotalMinor,
                        currency: viewingPo.currency,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 text-sm font-semibold text-foreground">
                    <span>Total:</span>
                    <span>
                      {formatMoney({
                        amountMinor: viewingPo.totalMinor,
                        currency: viewingPo.currency,
                      })}
                    </span>
                  </div>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingPo(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Confirm Issue Dialog */}
      <Dialog open={Boolean(confirmIssuePo)} onOpenChange={(o) => !o && setConfirmIssuePo(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Emitir orden de compra</DialogTitle>
            <DialogDescription>
              Al emitir {confirmIssuePo?.orderNumber}, se congelará la tasa BCV correspondiente a su
              fecha y el documento no podrá editarse ni eliminarse.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmIssuePo(null)}
              disabled={issueMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              onClick={() => confirmIssuePo && issueMutation.mutate(confirmIssuePo.id)}
              disabled={issueMutation.isPending}
            >
              {issueMutation.isPending ? "Emitiendo..." : "Emitir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
