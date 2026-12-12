import type { CurrentUser, PayableBalanceDto, ReceivableBalanceDto } from "@cuadre/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import type { ColumnDef } from "@tanstack/react-table";
import { Eye, Receipt } from "lucide-react";
import { useMemo, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { DataTable } from "@/components/ui/data-table";
import { canAccessPayments, canAccessReceipts } from "@/features/shell/navigation";
import { ApiRequestError, fetchPayables, fetchReceivables } from "@/lib/api";
import { formatDateEsVe, formatMoney } from "@/lib/format";
import { getApiErrorMessage } from "@/messages";

export type OutstandingBalancesScreenProps = {
  readonly user: CurrentUser;
};

export function OutstandingBalancesScreen({ user }: OutstandingBalancesScreenProps) {
  const allowReceivables = canAccessReceipts(user.role);
  const allowPayables = canAccessPayments(user.role);

  const [activeTab, setActiveTab] = useState<"receivables" | "payables">(
    allowReceivables ? "receivables" : "payables",
  );
  const [onlyOpen, setOnlyOpen] = useState(false);

  const receivablesQuery = useQuery({
    queryKey: ["receivables", onlyOpen],
    queryFn: () => fetchReceivables(onlyOpen),
    enabled: allowReceivables,
  });

  const payablesQuery = useQuery({
    queryKey: ["payables", onlyOpen],
    queryFn: () => fetchPayables(onlyOpen),
    enabled: allowPayables,
  });

  const receivableColumns = useMemo<ColumnDef<ReceivableBalanceDto, unknown>[]>(
    () => [
      {
        accessorKey: "invoiceNumber",
        header: "Factura",
        cell: ({ row }) => (
          <Link
            to="/invoices/$invoiceId"
            params={{ invoiceId: row.original.invoiceId }}
            className="rounded-sm font-mono text-xs font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {row.original.invoiceNumber}
          </Link>
        ),
      },
      {
        accessorKey: "customerLegalName",
        header: "Cliente",
        cell: ({ row }) => (
          <div className="max-w-40 leading-tight">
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
          <span className="whitespace-nowrap tabular-nums">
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
        accessorKey: "totalMinor",
        header: () => <span className="block text-right">Total</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums">
            {formatMoney({ amountMinor: row.original.totalMinor, currency: row.original.currency })}
          </span>
        ),
      },
      {
        accessorKey: "settledMinor",
        header: () => <span className="block text-right">Cobrado</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums text-success">
            {formatMoney({
              amountMinor: row.original.settledMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "outstandingBalanceMinor",
        header: () => <span className="block text-right">Saldo pendiente</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.outstandingBalanceMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        id: "status",
        header: "Estado",
        cell: ({ row }) =>
          row.original.outstandingBalanceMinor === 0 ? (
            <Badge variant="success">Saldado</Badge>
          ) : (
            <Badge variant="warning">Pendiente</Badge>
          ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => (
          <div className="flex justify-end gap-1">
            <Button variant="ghost" size="sm" asChild>
              <Link
                to="/invoices/$invoiceId"
                params={{ invoiceId: row.original.invoiceId }}
                aria-label={`Ver factura ${row.original.invoiceNumber}`}
              >
                <Eye className="h-3.5 w-3.5" aria-hidden="true" />
              </Link>
            </Button>
            {row.original.outstandingBalanceMinor > 0 ? (
              <Button variant="ghost" size="sm" asChild>
                <Link to="/billing" search={{ tab: "receipts", invoiceId: row.original.invoiceId }}>
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Cobrar</span>
                </Link>
              </Button>
            ) : null}
          </div>
        ),
      },
    ],
    [],
  );

  const payableColumns = useMemo<ColumnDef<PayableBalanceDto, unknown>[]>(
    () => [
      {
        accessorKey: "receiptNumber",
        header: "Recepción / Fact. prov.",
        cell: ({ row }) => (
          <div>
            <div className="whitespace-nowrap font-mono text-xs font-medium">
              {row.original.receiptNumber}
            </div>
            <div className="whitespace-nowrap text-xs text-foreground-muted">
              {row.original.supplierInvoiceNumber}
            </div>
          </div>
        ),
      },
      {
        accessorKey: "supplierLegalName",
        header: "Proveedor",
        cell: ({ row }) => (
          <div className="max-w-52 leading-tight">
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
        accessorKey: "documentDate",
        header: "Fecha",
        cell: ({ row }) => (
          <span className="whitespace-nowrap tabular-nums">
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
        accessorKey: "totalMinor",
        header: () => <span className="block text-right">Total</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums">
            {formatMoney({ amountMinor: row.original.totalMinor, currency: row.original.currency })}
          </span>
        ),
      },
      {
        accessorKey: "settledMinor",
        header: () => <span className="block text-right">Pagado</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums text-success">
            {formatMoney({
              amountMinor: row.original.settledMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "outstandingBalanceMinor",
        header: () => <span className="block text-right">Saldo pendiente</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.outstandingBalanceMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        id: "status",
        header: "Estado",
        cell: ({ row }) =>
          row.original.outstandingBalanceMinor === 0 ? (
            <Badge variant="success">Saldado</Badge>
          ) : (
            <Badge variant="warning">Pendiente</Badge>
          ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) =>
          row.original.outstandingBalanceMinor > 0 ? (
            <div className="flex justify-end">
              <Button variant="ghost" size="sm" asChild>
                <Link
                  to="/billing"
                  search={{ tab: "payments", goodsReceiptId: row.original.goodsReceiptId }}
                >
                  <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Pagar</span>
                </Link>
              </Button>
            </div>
          ) : null,
      },
    ],
    [],
  );

  const activeTotals =
    activeTab === "receivables" ? receivablesQuery.data?.totals : payablesQuery.data?.totals;

  const activeError = activeTab === "receivables" ? receivablesQuery.error : payablesQuery.error;
  const errorMessage =
    activeError instanceof ApiRequestError
      ? getApiErrorMessage(activeError.code)
      : activeError
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="balances-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="balances-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Saldos pendientes
          </h1>
          <p className="text-xs text-foreground-muted">
            Cuentas por cobrar (facturas emitidas) y por pagar (recepciones de mercancía emitidas),
            mantenidas en la moneda original de cada documento.
          </p>
        </div>

        <label className="flex min-h-6 cursor-pointer items-center gap-2 text-xs font-medium text-foreground">
          <input
            type="checkbox"
            checked={onlyOpen}
            onChange={(e) => setOnlyOpen(e.target.checked)}
            className="h-4 w-4 rounded-sm border border-border-strong accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <span>Solo con saldo pendiente</span>
        </label>
      </div>

      {/* Role-filtered tabs */}
      <div
        className="flex gap-2 border-b border-border pb-2"
        role="tablist"
        aria-label="Tipo de saldo"
      >
        {allowReceivables ? (
          <Button
            id="balances-tab-receivables"
            role="tab"
            aria-selected={activeTab === "receivables"}
            aria-controls="balances-panel-receivables"
            variant={activeTab === "receivables" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("receivables")}
          >
            Por cobrar
          </Button>
        ) : null}
        {allowPayables ? (
          <Button
            id="balances-tab-payables"
            role="tab"
            aria-selected={activeTab === "payables"}
            aria-controls="balances-panel-payables"
            variant={activeTab === "payables" ? "default" : "outline"}
            size="sm"
            onClick={() => setActiveTab("payables")}
          >
            Por pagar
          </Button>
        ) : null}
      </div>

      {/* Summary totals in document currencies */}
      {activeTotals ? (
        <div className="grid grid-cols-2 gap-4">
          <Card>
            <CardHeader className="pb-1">
              <h2 className="text-xs font-medium text-foreground-muted">
                {activeTab === "receivables"
                  ? "Total por cobrar en USD ($)"
                  : "Total por pagar en USD ($)"}
              </h2>
            </CardHeader>
            <CardContent>
              <div
                data-testid="balances-usd-total"
                className="text-xl font-semibold tabular-nums text-foreground"
              >
                {formatMoney({ amountMinor: activeTotals.usdOutstandingMinor, currency: "USD" })}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-1">
              <h2 className="text-xs font-medium text-foreground-muted">
                {activeTab === "receivables"
                  ? "Total por cobrar en VES (Bs.)"
                  : "Total por pagar en VES (Bs.)"}
              </h2>
            </CardHeader>
            <CardContent>
              <div
                data-testid="balances-ves-total"
                className="text-xl font-semibold tabular-nums text-foreground"
              >
                {formatMoney({ amountMinor: activeTotals.vesOutstandingMinor, currency: "VES" })}
              </div>
            </CardContent>
          </Card>
        </div>
      ) : null}

      {errorMessage ? <Alert variant="destructive">{errorMessage}</Alert> : null}

      {activeTab === "receivables" && allowReceivables ? (
        <div
          role="tabpanel"
          id="balances-panel-receivables"
          aria-labelledby="balances-tab-receivables"
        >
          {receivablesQuery.isLoading ? (
            <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
              Cargando cuentas por cobrar...
            </div>
          ) : (
            <DataTable
              columns={receivableColumns}
              data={receivablesQuery.data?.items ?? []}
              emptyMessage={
                onlyOpen
                  ? "No hay cuentas por cobrar con saldo pendiente."
                  : "No hay facturas emitidas registradas."
              }
            />
          )}
        </div>
      ) : null}

      {activeTab === "payables" && allowPayables ? (
        <div role="tabpanel" id="balances-panel-payables" aria-labelledby="balances-tab-payables">
          {payablesQuery.isLoading ? (
            <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
              Cargando cuentas por pagar...
            </div>
          ) : (
            <DataTable
              columns={payableColumns}
              data={payablesQuery.data?.items ?? []}
              emptyMessage={
                onlyOpen
                  ? "No hay cuentas por pagar con saldo pendiente."
                  : "No hay recepciones de mercancía emitidas registradas."
              }
            />
          )}
        </div>
      ) : null}
    </section>
  );
}
