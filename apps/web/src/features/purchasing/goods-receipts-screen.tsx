import {
  type CurrentUser,
  type GoodsReceiptDto,
  type PurchaseOrderDto,
  unitOfMeasureAllowsDecimals,
} from "@cuadre/contracts";
import { todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Eye, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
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
import { canWriteGoodsReceipts } from "@/features/shell/navigation";
import {
  ApiRequestError,
  createGoodsReceiptApi,
  deleteGoodsReceiptApi,
  fetchGoodsReceipts,
  fetchPurchaseOrders,
  issueGoodsReceiptApi,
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
  UNIT_OF_MEASURE_LABELS,
} from "@/messages";

export type GoodsReceiptsScreenProps = {
  readonly user: CurrentUser;
};

type GrLineDraft = {
  readonly purchaseOrderLineId: string;
  readonly productSku: string;
  readonly productName: string;
  readonly unitOfMeasure: PurchaseOrderDto["lines"][number]["unitOfMeasure"];
  readonly orderedQuantityMilli: number;
  receivedQuantity: string;
  unitCost: string;
};

export function GoodsReceiptsScreen({ user }: GoodsReceiptsScreenProps) {
  const canWrite = canWriteGoodsReceipts(user.role);
  const queryClient = useQueryClient();

  const [createOpen, setCreateOpen] = useState(false);
  const [viewingGr, setViewingGr] = useState<GoodsReceiptDto | null>(null);
  const [confirmIssueGr, setConfirmIssueGr] = useState<GoodsReceiptDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [selectedPoId, setSelectedPoId] = useState("");
  const [documentDate, setDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [supplierInvoiceNumber, setSupplierInvoiceNumber] = useState("");
  const [controlNumber, setControlNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lines, setLines] = useState<GrLineDraft[]>([]);
  const [formError, setFormError] = useState<string | null>(null);

  const receiptsQuery = useQuery({
    queryKey: ["goods-receipts"],
    queryFn: fetchGoodsReceipts,
  });

  const ordersQuery = useQuery({
    queryKey: ["purchase-orders"],
    queryFn: fetchPurchaseOrders,
    enabled: canWrite,
  });

  const existingPoIdsWithReceipt = useMemo(
    () => new Set((receiptsQuery.data?.items ?? []).map((r) => r.purchaseOrderId)),
    [receiptsQuery.data],
  );

  const receivablePos = useMemo(
    () =>
      (ordersQuery.data?.items ?? []).filter(
        (po) =>
          po.status === "ISSUED" &&
          !po.closedByGoodsReceiptId &&
          !existingPoIdsWithReceipt.has(po.id),
      ),
    [ordersQuery.data, existingPoIdsWithReceipt],
  );

  const selectedPo = useMemo(
    () => receivablePos.find((po) => po.id === selectedPoId) ?? null,
    [receivablePos, selectedPoId],
  );

  useEffect(() => {
    if (!createOpen) return;
    setFormError(null);
    setDocumentDate(todayVenezuelaIsoDate());
    setSupplierInvoiceNumber("");
    setControlNumber("");
    setNotes("");
    const firstPo = receivablePos[0];
    setSelectedPoId(firstPo?.id ?? "");
  }, [createOpen, receivablePos]);

  useEffect(() => {
    if (!selectedPo) {
      setLines([]);
      return;
    }
    setLines(
      selectedPo.lines.map((l) => ({
        purchaseOrderLineId: l.id,
        productSku: l.productSku,
        productName: l.productName,
        unitOfMeasure: l.unitOfMeasure,
        orderedQuantityMilli: l.quantityMilli,
        receivedQuantity: formatQuantityEsVe(
          l.quantityMilli,
          unitOfMeasureAllowsDecimals(l.unitOfMeasure),
        ),
        unitCost: formatMinorEsVe(l.unitCostMinor),
      })),
    );
  }, [selectedPo]);

  const createMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPo) throw new Error(FIELD_VALIDATION_MESSAGES.purchaseOrderRequired);
      if (!documentDate) throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      if (!supplierInvoiceNumber.trim()) {
        throw new Error(FIELD_VALIDATION_MESSAGES.supplierInvoiceRequired);
      }
      if (!controlNumber.trim()) {
        throw new Error(FIELD_VALIDATION_MESSAGES.controlNumberRequired);
      }

      let hasPositive = false;
      const parsedLines = lines.map((line) => {
        const allowDecimals = unitOfMeasureAllowsDecimals(line.unitOfMeasure);
        const qtyRes = parseQuantityInputEsVe(line.receivedQuantity, allowDecimals, {
          allowZero: true,
        });
        if (!qtyRes.ok) {
          throw new Error(
            qtyRes.error === "DECIMALS_NOT_ALLOWED"
              ? `${line.productSku}: ${FIELD_VALIDATION_MESSAGES.quantityIntegerOnly}`
              : `${line.productSku}: ${FIELD_VALIDATION_MESSAGES.quantityInvalid}`,
          );
        }
        if (qtyRes.value > line.orderedQuantityMilli) {
          throw new Error(
            `${line.productSku}: ${FIELD_VALIDATION_MESSAGES.quantityExceedsOrdered}`,
          );
        }
        if (qtyRes.value > 0) hasPositive = true;

        const costRes = parseMoneyInputEsVe(line.unitCost, selectedPo.currency);
        if (!costRes.ok || costRes.value.amountMinor <= 0) {
          throw new Error(`${line.productSku}: ${FIELD_VALIDATION_MESSAGES.costInvalid}`);
        }

        return {
          purchaseOrderLineId: line.purchaseOrderLineId,
          receivedQuantityMilli: qtyRes.value,
          unitCostMinor: costRes.value.amountMinor,
        };
      });

      if (!hasPositive) {
        throw new Error(FIELD_VALIDATION_MESSAGES.positiveReceivedRequired);
      }

      return createGoodsReceiptApi({
        purchaseOrderId: selectedPo.id,
        documentDate,
        supplierInvoiceNumber: supplierInvoiceNumber.trim(),
        controlNumber: controlNumber.trim(),
        notes: notes.trim() || null,
        lines: parsedLines,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      setCreateOpen(false);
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
    mutationFn: (id: string) => issueGoodsReceiptApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
      await queryClient.invalidateQueries({ queryKey: ["purchase-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      await queryClient.invalidateQueries({ queryKey: ["kardex"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-balances"] });
      setConfirmIssueGr(null);
      setActionError(null);
    },
    onError: (err) => {
      setConfirmIssueGr(null);
      setActionError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR"),
      );
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteGoodsReceiptApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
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

  const columns = useMemo<ColumnDef<GoodsReceiptDto, unknown>[]>(
    () => [
      {
        accessorKey: "receiptNumber",
        header: "N.º",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs font-medium text-foreground">
            {row.original.receiptNumber}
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
        accessorKey: "purchaseOrderNumber",
        header: "Orden de compra",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs text-foreground-muted">
            {row.original.purchaseOrderNumber}
          </span>
        ),
      },
      {
        accessorKey: "supplierLegalName",
        header: "Proveedor",
        cell: ({ row }) => (
          <div className="max-w-64 leading-tight">
            <div
              className="truncate text-xs font-medium text-foreground"
              title={row.original.supplierLegalName}
            >
              {row.original.supplierLegalName}
            </div>
            <div className="truncate text-xs text-foreground-muted">
              Fact. {row.original.supplierInvoiceNumber} · Ctrl {row.original.controlNumber}
            </div>
          </div>
        ),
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
        accessorKey: "outstandingBalanceMinor",
        header: () => <span className="block text-right">Saldo pendiente</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.outstandingBalanceMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "status",
        header: "Estado",
        cell: ({ row }) => (
          <Badge variant={row.original.status === "ISSUED" ? "success" : "default"}>
            {DOCUMENT_STATUS_LABELS[row.original.status]}
          </Badge>
        ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => {
          const gr = row.original;
          return (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setViewingGr(gr)}
                aria-label={`Ver ${gr.receiptNumber}`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Ver</span>
              </Button>
              {canWrite && gr.status === "DRAFT" ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmIssueGr(gr)}
                    aria-label={`Emitir ${gr.receiptNumber}`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Emitir</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteMutation.mutate(gr.id)}
                    aria-label={`Eliminar ${gr.receiptNumber}`}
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
    [canWrite, deleteMutation],
  );

  const loadError =
    receiptsQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(receiptsQuery.error.code)
      : receiptsQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="goods-receipts-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="goods-receipts-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Recepciones de mercancía
          </h1>
          <p className="text-xs text-foreground-muted">
            Entrada de mercancía contra una orden de compra emitida. Al emitir actualiza Kardex,
            costo promedio y saldo por pagar.
          </p>
        </div>

        {canWrite ? (
          <Button onClick={() => setCreateOpen(true)}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nueva recepción</span>
          </Button>
        ) : null}
      </div>

      {actionError ? <Alert variant="destructive">{actionError}</Alert> : null}
      {loadError ? <Alert variant="destructive">{loadError}</Alert> : null}

      {receiptsQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando recepciones de mercancía...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={receiptsQuery.data?.items ?? []}
          emptyMessage="No hay recepciones de mercancía registradas."
        />
      )}

      {/* Create Dialog */}
      {canWrite ? (
        <Dialog open={createOpen} onOpenChange={setCreateOpen}>
          <DialogContent className="max-w-3xl">
            <DialogHeader>
              <DialogTitle>Nueva recepción de mercancía</DialogTitle>
              <DialogDescription>
                Selecciona una orden de compra emitida. Puedes recibir menos de lo ordenado y
                ajustar el costo unitario según la factura del proveedor.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFormError(null);
                createMutation.mutate();
              }}
              className="space-y-4"
            >
              {formError ? <Alert variant="destructive">{formError}</Alert> : null}

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gr-po">Orden de compra</Label>
                  <select
                    id="gr-po"
                    value={selectedPoId}
                    onChange={(e) => setSelectedPoId(e.target.value)}
                    className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    required
                  >
                    <option value="">Selecciona una orden emitida...</option>
                    {receivablePos.map((po) => (
                      <option key={po.id} value={po.id}>
                        {po.orderNumber} — {po.supplierLegalName} ({po.currency})
                      </option>
                    ))}
                  </select>
                  {receivablePos.length === 0 ? (
                    <p className="text-xs text-foreground-muted">
                      No hay órdenes de compra emitidas pendientes de recepción.
                    </p>
                  ) : null}
                </div>

                <div className="space-y-1">
                  <Label htmlFor="gr-date">Fecha</Label>
                  <Input
                    id="gr-date"
                    type="date"
                    value={documentDate}
                    max={todayVenezuelaIsoDate()}
                    onChange={(e) => setDocumentDate(e.target.value)}
                    required
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label htmlFor="gr-invoice-no">N.º de factura del proveedor</Label>
                  <Input
                    id="gr-invoice-no"
                    placeholder="FAC-000123"
                    value={supplierInvoiceNumber}
                    onChange={(e) => setSupplierInvoiceNumber(e.target.value)}
                    required
                  />
                </div>

                <div className="space-y-1">
                  <Label htmlFor="gr-control-no">N.º de control</Label>
                  <Input
                    id="gr-control-no"
                    placeholder="00-001234"
                    value={controlNumber}
                    onChange={(e) => setControlNumber(e.target.value)}
                    required
                  />
                </div>
              </div>

              {selectedPo ? (
                <div className="space-y-2 rounded-sm border border-border bg-surface-muted p-2">
                  <div className="text-xs font-semibold text-foreground">
                    Líneas a recibir ({selectedPo.currency})
                  </div>
                  {lines.map((line, idx) => (
                    <div
                      key={line.purchaseOrderLineId}
                      className="grid grid-cols-12 items-end gap-2 rounded-sm bg-surface p-2"
                    >
                      <div className="col-span-5">
                        <div className="text-xs font-medium text-foreground">
                          <span className="font-mono">{line.productSku}</span> — {line.productName}
                        </div>
                        <div className="text-xs text-foreground-muted">
                          Ordenado:{" "}
                          {formatQuantityEsVe(
                            line.orderedQuantityMilli,
                            unitOfMeasureAllowsDecimals(line.unitOfMeasure),
                          )}{" "}
                          {UNIT_OF_MEASURE_LABELS[line.unitOfMeasure]}
                        </div>
                      </div>

                      <div className="col-span-3 space-y-1">
                        <Label htmlFor={`gr-qty-${idx}`}>Cant. recibida</Label>
                        <Input
                          id={`gr-qty-${idx}`}
                          value={line.receivedQuantity}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, receivedQuantity: val } : l)),
                            );
                          }}
                          className="text-right tabular-nums"
                          required
                        />
                      </div>

                      <div className="col-span-4 space-y-1">
                        <Label htmlFor={`gr-cost-${idx}`}>Costo unit. (sin IVA)</Label>
                        <MoneyInput
                          id={`gr-cost-${idx}`}
                          currency={selectedPo.currency}
                          value={line.unitCost}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLines((prev) =>
                              prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l)),
                            );
                          }}
                          required
                        />
                      </div>
                    </div>
                  ))}
                </div>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="gr-notes">Notas (opcional)</Label>
                <Input
                  id="gr-notes"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Comentarios de recepción..."
                />
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setCreateOpen(false)}
                  disabled={createMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={createMutation.isPending || !selectedPo}>
                  {createMutation.isPending ? "Guardando..." : "Guardar borrador"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}

      {/* Detail Dialog */}
      <Dialog open={Boolean(viewingGr)} onOpenChange={(o) => !o && setViewingGr(null)}>
        <DialogContent className="max-w-3xl">
          {viewingGr ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>Recepción {viewingGr.receiptNumber}</span>
                  <Badge variant={viewingGr.status === "ISSUED" ? "success" : "default"}>
                    {DOCUMENT_STATUS_LABELS[viewingGr.status]}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  Orden {viewingGr.purchaseOrderNumber} · {viewingGr.supplierLegalName} (
                  {viewingGr.supplierRif}) · Fact. {viewingGr.supplierInvoiceNumber} · Control{" "}
                  {viewingGr.controlNumber}
                </DialogDescription>
              </DialogHeader>

              {viewingGr.frozenRate ? (
                <div className="rounded-sm border border-border bg-surface-muted px-3 py-2 text-xs">
                  <span className="font-medium text-foreground">Tasa BCV (congelada): </span>
                  <span className="font-mono tabular-nums">
                    Bs. {formatRateStringEsVe(viewingGr.frozenRate)}
                  </span>
                  {viewingGr.frozenRateDate ? (
                    <span className="text-foreground-muted">
                      {" "}
                      (vigencia {formatDateEsVe(viewingGr.frozenRateDate)})
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="overflow-x-auto rounded-sm border border-border">
                <table className="w-full text-xs">
                  <thead className="border-b border-border bg-surface-muted text-foreground-muted">
                    <tr>
                      <th className="px-2.5 py-1.5 text-left font-medium">Producto</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Ordenado</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Recibido</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Costo unit.</th>
                      <th className="px-2.5 py-1.5 text-right font-medium">Subtotal</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {viewingGr.lines.map((line) => (
                      <tr key={line.id}>
                        <td className="px-2.5 py-1.5">
                          <span className="font-mono font-medium">{line.productSku}</span> —{" "}
                          {line.productName}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums text-foreground-muted">
                          {formatQuantityEsVe(
                            line.orderedQuantityMilli,
                            unitOfMeasureAllowsDecimals(line.unitOfMeasure),
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                          {formatQuantityEsVe(
                            line.receivedQuantityMilli,
                            unitOfMeasureAllowsDecimals(line.unitOfMeasure),
                          )}
                        </td>
                        <td className="px-2.5 py-1.5 text-right tabular-nums">
                          {formatMoney({
                            amountMinor: line.unitCostMinor,
                            currency: viewingGr.currency,
                          })}
                        </td>
                        <td className="px-2.5 py-1.5 text-right font-medium tabular-nums">
                          {formatMoney({
                            amountMinor: line.lineSubtotalMinor,
                            currency: viewingGr.currency,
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
                        amountMinor: viewingGr.subtotalMinor,
                        currency: viewingGr.currency,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between text-foreground-muted">
                    <span>IVA:</span>
                    <span>
                      {formatMoney({
                        amountMinor: viewingGr.ivaTotalMinor,
                        currency: viewingGr.currency,
                      })}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 text-sm font-semibold text-foreground">
                    <span>Total:</span>
                    <span>
                      {formatMoney({
                        amountMinor: viewingGr.totalMinor,
                        currency: viewingGr.currency,
                      })}
                    </span>
                  </div>
                  {viewingGr.status === "ISSUED" ? (
                    <div className="flex justify-between text-foreground-muted">
                      <span>Saldo pendiente:</span>
                      <span className="font-medium text-foreground">
                        {formatMoney({
                          amountMinor: viewingGr.outstandingBalanceMinor,
                          currency: viewingGr.currency,
                        })}
                      </span>
                    </div>
                  ) : null}
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" onClick={() => setViewingGr(null)}>
                  Cerrar
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      {/* Confirm Issue Dialog */}
      <Dialog open={Boolean(confirmIssueGr)} onOpenChange={(o) => !o && setConfirmIssueGr(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Emitir recepción de mercancía</DialogTitle>
            <DialogDescription>
              Al emitir {confirmIssueGr?.receiptNumber}, se congelará la tasa BCV, se registrarán
              las entradas en el Kardex con costo promedio en USD (sin IVA), se cerrará la orden de
              compra y se abrirá el saldo por pagar.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setConfirmIssueGr(null)}
              disabled={issueMutation.isPending}
            >
              Cancelar
            </Button>
            <Button
              onClick={() => confirmIssueGr && issueMutation.mutate(confirmIssueGr.id)}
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
