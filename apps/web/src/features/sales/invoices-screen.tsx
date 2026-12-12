import type { CurrentUser, DocumentCurrency, InvoiceDto, SalesOrderDto } from "@cuadre/contracts";
import { todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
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
import { canWriteInvoices } from "@/features/shell/navigation";
import {
  ApiRequestError,
  createInvoiceApi,
  deleteInvoiceApi,
  fetchInvoices,
  fetchSalesOrders,
  issueInvoiceApi,
  updateInvoiceApi,
} from "@/lib/api";
import { formatDateEsVe, formatMoney } from "@/lib/format";
import { DOCUMENT_STATUS_LABELS, FIELD_VALIDATION_MESSAGES, getApiErrorMessage } from "@/messages";

export type InvoicesScreenProps = {
  readonly user: CurrentUser;
};

export function InvoicesScreen({ user }: InvoicesScreenProps) {
  const canWrite = canWriteInvoices(user.role);
  const queryClient = useQueryClient();

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingInv, setEditingInv] = useState<InvoiceDto | null>(null);
  const [confirmIssueInv, setConfirmIssueInv] = useState<InvoiceDto | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const [salesOrderId, setSalesOrderId] = useState("");
  const [currency, setCurrency] = useState<DocumentCurrency>("USD");
  const [documentDate, setDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [notes, setNotes] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const invoicesQuery = useQuery({
    queryKey: ["invoices"],
    queryFn: fetchInvoices,
  });

  const salesOrdersQuery = useQuery({
    queryKey: ["sales-orders"],
    queryFn: fetchSalesOrders,
    enabled: canWrite,
  });

  const existingInvoiceSoIds = useMemo(
    () => new Set((invoicesQuery.data?.items ?? []).map((inv) => inv.salesOrderId)),
    [invoicesQuery.data],
  );

  const eligibleSalesOrders: readonly SalesOrderDto[] = useMemo(
    () =>
      (salesOrdersQuery.data?.items ?? []).filter(
        (so) =>
          so.status === "ISSUED" && !so.invoicedByInvoiceId && !existingInvoiceSoIds.has(so.id),
      ),
    [salesOrdersQuery.data, existingInvoiceSoIds],
  );

  useEffect(() => {
    if (!editorOpen) return;
    setFormError(null);
    if (editingInv) {
      setSalesOrderId(editingInv.salesOrderId);
      setCurrency(editingInv.currency);
      setDocumentDate(editingInv.documentDate);
      setNotes(editingInv.notes ?? "");
    } else {
      setSalesOrderId(eligibleSalesOrders[0]?.id ?? "");
      setCurrency("USD");
      setDocumentDate(todayVenezuelaIsoDate());
      setNotes("");
    }
  }, [editorOpen, editingInv, eligibleSalesOrders]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!documentDate) throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      if (editingInv) {
        return updateInvoiceApi(editingInv.id, {
          currency,
          documentDate,
          notes: notes.trim() || null,
        });
      }
      if (!salesOrderId) throw new Error(FIELD_VALIDATION_MESSAGES.salesOrderRequired);
      return createInvoiceApi({
        salesOrderId,
        currency,
        documentDate,
        notes: notes.trim() || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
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
    mutationFn: (id: string) => issueInvoiceApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-balances"] });
      await queryClient.invalidateQueries({ queryKey: ["kardex"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      await queryClient.invalidateQueries({ queryKey: ["receivables"] });
      setConfirmIssueInv(null);
      setActionError(null);
    },
    onError: (err) => {
      const msg =
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR");
      setActionError(msg);
      setConfirmIssueInv(null);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => deleteInvoiceApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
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
    setEditingInv(null);
    setEditorOpen(true);
  }, []);

  const handleOpenEdit = useCallback((inv: InvoiceDto) => {
    setEditingInv(inv);
    setEditorOpen(true);
  }, []);

  const columns = useMemo<ColumnDef<InvoiceDto, unknown>[]>(
    () => [
      {
        accessorKey: "invoiceNumber",
        header: "N.º de factura",
        cell: ({ row }) =>
          row.original.invoiceNumber ? (
            <Link
              to="/invoices/$invoiceId"
              params={{ invoiceId: row.original.id }}
              className="font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {row.original.invoiceNumber}
            </Link>
          ) : (
            <span className="text-xs italic text-foreground-muted">Sin asignar (borrador)</span>
          ),
      },
      {
        accessorKey: "salesOrderNumber",
        header: "Pedido",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs text-foreground-muted">
            {row.original.salesOrderNumber}
          </span>
        ),
      },
      {
        accessorKey: "customerLegalName",
        header: "Cliente",
        cell: ({ row }) => (
          <div className="max-w-52 leading-tight">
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
        accessorKey: "currency",
        header: "Moneda",
        cell: ({ row }) => <Badge variant="default">{row.original.currency}</Badge>,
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
        accessorKey: "totalMinor",
        header: () => <span className="block text-right">Total</span>,
        cell: ({ row }) => (
          <div className="whitespace-nowrap text-right">
            <div className="font-medium tabular-nums text-foreground">
              {formatMoney({
                amountMinor: row.original.totalMinor,
                currency: row.original.currency,
              })}
            </div>
            {row.original.currency === "USD" && row.original.vesEquivalentTotalMinor !== null ? (
              <div className="text-xs tabular-nums text-foreground-muted">
                Equiv.:{" "}
                {formatMoney({
                  amountMinor: row.original.vesEquivalentTotalMinor,
                  currency: "VES",
                })}
              </div>
            ) : null}
          </div>
        ),
      },
      {
        accessorKey: "outstandingBalanceMinor",
        header: () => <span className="block text-right">Saldo pendiente</span>,
        cell: ({ row }) =>
          row.original.status === "ISSUED" ? (
            <span className="block whitespace-nowrap text-right font-medium tabular-nums text-foreground">
              {formatMoney({
                amountMinor: row.original.outstandingBalanceMinor,
                currency: row.original.currency,
              })}
            </span>
          ) : (
            <span className="block text-right text-xs text-foreground-muted">—</span>
          ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => {
          const inv = row.original;
          const labelRef = inv.invoiceNumber ?? inv.salesOrderNumber;
          return (
            <div className="flex justify-end gap-1">
              <Button variant="ghost" size="sm" asChild>
                <Link
                  to="/invoices/$invoiceId"
                  params={{ invoiceId: inv.id }}
                  aria-label={`Ver factura ${labelRef}`}
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Ver</span>
                </Link>
              </Button>
              {canWrite && inv.status === "DRAFT" ? (
                <>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => handleOpenEdit(inv)}
                    aria-label={`Editar factura ${labelRef}`}
                  >
                    <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setConfirmIssueInv(inv)}
                    aria-label={`Emitir factura ${labelRef}`}
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Emitir</span>
                  </Button>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => deleteMutation.mutate(inv.id)}
                    aria-label={`Eliminar factura ${labelRef}`}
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
    invoicesQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(invoicesQuery.error.code)
      : invoicesQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="invoices-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="invoices-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Facturas
          </h1>
          <p className="text-xs text-foreground-muted">
            Facturación 1:1 desde pedidos emitidos en USD o VES. El número correlativo de 8 dígitos
            y la salida de Kardex se asignan únicamente al emitir.
          </p>
        </div>

        {canWrite ? (
          <Button onClick={handleOpenCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Nueva factura</span>
          </Button>
        ) : null}
      </div>

      {actionError ? <Alert variant="destructive">{actionError}</Alert> : null}
      {loadError ? <Alert variant="destructive">{loadError}</Alert> : null}

      {invoicesQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando facturas...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={invoicesQuery.data?.items ?? []}
          emptyMessage="No hay facturas registradas."
        />
      )}

      {/* Create / Edit Draft Invoice Dialog */}
      <Dialog open={editorOpen} onOpenChange={setEditorOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingInv
                ? `Editar borrador de factura (${editingInv.salesOrderNumber})`
                : "Nueva factura"}
            </DialogTitle>
            <DialogDescription>
              Los borradores no consumen número correlativo ni mueven inventario hasta que se
              emiten.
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

            {!editingInv ? (
              <div className="space-y-1">
                <Label htmlFor="inv-sales-order">Pedido emitido</Label>
                <select
                  id="inv-sales-order"
                  value={salesOrderId}
                  onChange={(e) => setSalesOrderId(e.target.value)}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Selecciona un pedido emitido...</option>
                  {eligibleSalesOrders.map((so) => (
                    <option key={so.id} value={so.id}>
                      {so.orderNumber} — {so.customerLegalName} (
                      {formatMoney({ amountMinor: so.totalUsdMinor, currency: "USD" })})
                    </option>
                  ))}
                </select>
                {eligibleSalesOrders.length === 0 ? (
                  <p className="text-xs text-foreground-muted">
                    No hay pedidos emitidos pendientes de facturación.
                  </p>
                ) : null}
              </div>
            ) : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="inv-currency">Moneda del documento</Label>
                <select
                  id="inv-currency"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value as DocumentCurrency)}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="USD">USD ($)</option>
                  <option value="VES">VES (Bs.)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="inv-date">Fecha</Label>
                <Input
                  id="inv-date"
                  type="date"
                  value={documentDate}
                  max={todayVenezuelaIsoDate()}
                  onChange={(e) => setDocumentDate(e.target.value)}
                />
              </div>
            </div>

            <p className="rounded-sm border border-border bg-surface-muted p-2.5 text-xs text-foreground-muted">
              {currency === "USD"
                ? "Factura en USD: al emitir se mostrará el equivalente en Bs. calculado sobre los totales a la tasa BCV congelada."
                : "Factura en VES: al emitir se convertirá el precio unitario en USD de cada línea a la tasa BCV congelada y luego se multiplicará por la cantidad."}
            </p>

            <div className="space-y-1">
              <Label htmlFor="inv-notes">Notas (opcional)</Label>
              <Input
                id="inv-notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={500}
              />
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

      {/* Confirm Issue Dialog */}
      <Dialog
        open={Boolean(confirmIssueInv)}
        onOpenChange={(open) => !open && setConfirmIssueInv(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emitir factura ({confirmIssueInv?.salesOrderNumber})</DialogTitle>
            <DialogDescription>
              Al emitir la factura en {confirmIssueInv?.currency}, se congelará la tasa BCV, se
              asignará el siguiente número correlativo de 8 dígitos, se registrará la salida de
              Kardex al costo promedio en USD y se abrirá el saldo pendiente por cobrar. Esta acción
              es inmutable.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmIssueInv(null)}>
              Cancelar
            </Button>
            <Button
              disabled={issueMutation.isPending}
              onClick={() => confirmIssueInv && issueMutation.mutate(confirmIssueInv.id)}
            >
              {issueMutation.isPending ? "Emitiendo..." : "Emitir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
