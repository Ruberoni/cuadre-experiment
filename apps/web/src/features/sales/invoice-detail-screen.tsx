import { type CurrentUser, unitOfMeasureAllowsDecimals } from "@cuadre/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowLeft, CheckCircle2, Printer, Receipt } from "lucide-react";
import { useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { canAccessReceipts, canWriteInvoices } from "@/features/shell/navigation";
import { ApiRequestError, fetchInvoiceById, issueInvoiceApi } from "@/lib/api";
import {
  formatDateEsVe,
  formatMoney,
  formatQuantityEsVe,
  formatRateStringEsVe,
} from "@/lib/format";
import {
  DOCUMENT_STATUS_LABELS,
  getApiErrorMessage,
  IVA_RATE_SHORT_LABELS,
  UNIT_OF_MEASURE_LABELS,
} from "@/messages";

export type InvoiceDetailScreenProps = {
  readonly user: CurrentUser;
  readonly invoiceId: string;
};

export function InvoiceDetailScreen({ user, invoiceId }: InvoiceDetailScreenProps) {
  const canWrite = canWriteInvoices(user.role);
  const canCollect = canAccessReceipts(user.role);
  const queryClient = useQueryClient();
  const [actionError, setActionError] = useState<string | null>(null);

  const invoiceQuery = useQuery({
    queryKey: ["invoices", invoiceId],
    queryFn: () => fetchInvoiceById(invoiceId),
  });

  const issueMutation = useMutation({
    mutationFn: () => issueInvoiceApi(invoiceId),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
      await queryClient.invalidateQueries({ queryKey: ["sales-orders"] });
      await queryClient.invalidateQueries({ queryKey: ["stock-balances"] });
      await queryClient.invalidateQueries({ queryKey: ["kardex"] });
      await queryClient.invalidateQueries({ queryKey: ["receivables"] });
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

  const loadError =
    invoiceQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(invoiceQuery.error.code)
      : invoiceQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  if (invoiceQuery.isLoading) {
    return (
      <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
        Cargando factura...
      </div>
    );
  }

  if (loadError || !invoiceQuery.data) {
    return (
      <div className="space-y-4">
        <Button variant="outline" size="sm" asChild>
          <Link to="/invoices">
            <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Volver a Facturas</span>
          </Link>
        </Button>
        <Alert variant="destructive">{loadError ?? getApiErrorMessage("INVOICE_NOT_FOUND")}</Alert>
      </div>
    );
  }

  const inv = invoiceQuery.data.item;
  const settledMinor = inv.status === "ISSUED" ? inv.totalMinor - inv.outstandingBalanceMinor : 0;

  return (
    <section aria-labelledby="invoice-detail-heading" className="space-y-4">
      {/* Screen-only toolbar */}
      <div className="flex items-center justify-between gap-4 print:hidden">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" asChild>
            <Link to="/invoices">
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Facturas</span>
            </Link>
          </Button>
          <Badge variant={inv.status === "ISSUED" ? "success" : "default"}>
            {DOCUMENT_STATUS_LABELS[inv.status]}
          </Badge>
        </div>

        <div className="flex items-center gap-2">
          {canWrite && inv.status === "DRAFT" ? (
            <Button
              size="sm"
              disabled={issueMutation.isPending}
              onClick={() => issueMutation.mutate()}
            >
              <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{issueMutation.isPending ? "Emitiendo..." : "Emitir"}</span>
            </Button>
          ) : null}

          {canCollect && inv.status === "ISSUED" && inv.outstandingBalanceMinor > 0 ? (
            <Button variant="secondary" size="sm" asChild>
              <Link to="/billing" search={{ tab: "receipts", invoiceId: inv.id }}>
                <Receipt className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Registrar cobro</span>
              </Link>
            </Button>
          ) : null}

          <Button variant="outline" size="sm" onClick={() => window.print()}>
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Imprimir</span>
          </Button>
        </div>
      </div>

      {actionError ? (
        <div className="print:hidden">
          <Alert variant="destructive">{actionError}</Alert>
        </div>
      ) : null}

      {/* Screen-only receivable summary bar */}
      {inv.status === "ISSUED" ? (
        <div className="grid grid-cols-3 gap-4 print:hidden">
          <div className="rounded-md border border-border bg-surface p-3">
            <div className="text-xs text-foreground-muted">Total factura</div>
            <div className="text-lg font-semibold tabular-nums text-foreground">
              {formatMoney({ amountMinor: inv.totalMinor, currency: inv.currency })}
            </div>
          </div>
          <div className="rounded-md border border-border bg-surface p-3">
            <div className="text-xs text-foreground-muted">Cobrado</div>
            <div className="text-lg font-semibold tabular-nums text-success">
              {formatMoney({ amountMinor: settledMinor, currency: inv.currency })}
            </div>
          </div>
          <div className="rounded-md border border-border bg-surface p-3">
            <div className="text-xs text-foreground-muted">Saldo pendiente</div>
            <div
              data-testid="invoice-outstanding-balance"
              className="text-lg font-semibold tabular-nums text-foreground"
            >
              {formatMoney({ amountMinor: inv.outstandingBalanceMinor, currency: inv.currency })}
            </div>
          </div>
        </div>
      ) : null}

      {/* Printable Invoice Document Sheet */}
      <article
        data-testid="invoice-print-sheet"
        className="space-y-5 rounded-md border border-border bg-surface p-6 text-foreground print:rounded-none print:border-0 print:p-0"
      >
        {/* Non-fiscal legal banner (docs/PLAN.md) */}
        <div
          data-testid="non-fiscal-banner"
          className="rounded-sm border border-warning bg-warning-surface px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-warning"
        >
          DOCUMENTO NO FISCAL — Uso administrativo interno. No sustituye factura fiscal ni posee N.º
          de control SENIAT.
        </div>

        {/* Header: Company Data + Document Metadata */}
        <div className="flex items-start justify-between gap-6 border-b border-border pb-4">
          <div className="space-y-1">
            <h1
              id="invoice-detail-heading"
              className="text-lg font-semibold tracking-tight text-foreground"
            >
              {inv.companyLegalName}
            </h1>
            <p className="font-mono text-xs text-foreground">RIF: {inv.companyRif}</p>
            <p className="max-w-md text-xs text-foreground-muted">{inv.companyAddress}</p>
            <p className="text-xs font-medium text-foreground-muted">Contribuyente especial</p>
          </div>

          <div className="min-w-64 space-y-1 rounded-sm border border-border bg-surface-muted p-3 text-xs">
            <div className="flex items-center justify-between gap-4">
              <span className="text-foreground-muted">Factura N.º:</span>
              <span
                data-testid="invoice-number-display"
                className="font-mono text-sm font-semibold text-foreground"
              >
                {inv.invoiceNumber ?? "BORRADOR"}
              </span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-foreground-muted">Fecha:</span>
              <span className="tabular-nums font-medium">{formatDateEsVe(inv.documentDate)}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-foreground-muted">Pedido:</span>
              <span className="font-mono">{inv.salesOrderNumber}</span>
            </div>
            <div className="flex items-center justify-between gap-4">
              <span className="text-foreground-muted">Moneda del documento:</span>
              <span className="font-medium">{inv.currency}</span>
            </div>
            {inv.frozenRate ? (
              <div className="flex items-center justify-between gap-4 border-t border-border pt-1">
                <span className="text-foreground-muted">Tasa BCV (congelada):</span>
                <span className="font-mono tabular-nums font-medium">
                  Bs. {formatRateStringEsVe(inv.frozenRate)}
                </span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Customer Snapshot Block */}
        <div className="rounded-sm border border-border p-3 text-xs print:break-inside-avoid">
          <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-foreground-muted">
            Datos del cliente
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-foreground-muted">Razón social: </span>
              <span data-testid="invoice-customer-name" className="font-medium text-foreground">
                {inv.customerLegalName}
              </span>
            </div>
            <div>
              <span className="text-foreground-muted">RIF: </span>
              <span
                data-testid="invoice-customer-rif"
                className="font-mono font-medium text-foreground"
              >
                {inv.customerRif}
              </span>
            </div>
            {inv.customerAddress ? (
              <div className="col-span-2">
                <span className="text-foreground-muted">Dirección: </span>
                <span className="text-foreground">{inv.customerAddress}</span>
              </div>
            ) : null}
          </div>
        </div>

        {/* Lines Table */}
        <div className="overflow-hidden rounded-sm border border-border">
          <table className="w-full text-left text-xs">
            <thead className="bg-surface-muted text-foreground-muted">
              <tr>
                <th className="px-2.5 py-2">#</th>
                <th className="px-2.5 py-2">Código / SKU</th>
                <th className="px-2.5 py-2">Producto</th>
                <th className="px-2.5 py-2">Unidad</th>
                <th className="px-2.5 py-2">Alícuota</th>
                <th className="px-2.5 py-2 text-right">Cantidad</th>
                <th className="px-2.5 py-2 text-right">Precio unitario</th>
                <th className="px-2.5 py-2 text-right">Subtotal</th>
              </tr>
            </thead>
            <tbody>
              {inv.lines.map((line) => (
                <tr key={line.id} className="border-t border-border">
                  <td className="px-2.5 py-2 tabular-nums text-foreground-muted">
                    {line.lineNumber}
                  </td>
                  <td className="px-2.5 py-2 font-mono font-medium">{line.productSku}</td>
                  <td className="px-2.5 py-2">{line.productName}</td>
                  <td className="px-2.5 py-2 text-foreground-muted">
                    {UNIT_OF_MEASURE_LABELS[line.unitOfMeasure]}
                  </td>
                  <td className="px-2.5 py-2">{IVA_RATE_SHORT_LABELS[line.ivaRate]}</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">
                    {formatQuantityEsVe(
                      line.quantityMilli,
                      unitOfMeasureAllowsDecimals(line.unitOfMeasure),
                    )}
                  </td>
                  <td className="px-2.5 py-2 text-right tabular-nums">
                    {formatMoney({ amountMinor: line.unitPriceMinor, currency: inv.currency })}
                  </td>
                  <td className="px-2.5 py-2 text-right font-medium tabular-nums">
                    {formatMoney({ amountMinor: line.lineSubtotalMinor, currency: inv.currency })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Tax Breakdown & Totals (IVA per taxable base, VES equivalent for USD invoices) */}
        <div className="flex items-start justify-between gap-6 print:break-inside-avoid">
          <div className="max-w-md space-y-1 text-xs text-foreground-muted">
            {inv.notes ? (
              <div>
                <span className="font-medium text-foreground">Notas: </span>
                {inv.notes}
              </div>
            ) : null}
            <p>
              Nota fiscal: el IVA se calcula sobre la base imponible agrupada por alícuota. El IGTF
              (3%) aplica exclusivamente sobre cobros en moneda extranjera y no forma parte de esta
              factura.
            </p>
          </div>

          <div className="w-80 space-y-1.5 rounded-sm border border-border bg-surface-muted p-3 text-xs">
            {inv.baseExemptMinor > 0 ? (
              <div className="flex justify-between">
                <span className="text-foreground-muted">Monto exento:</span>
                <span className="tabular-nums">
                  {formatMoney({ amountMinor: inv.baseExemptMinor, currency: inv.currency })}
                </span>
              </div>
            ) : null}
            {inv.baseGeneralMinor > 0 ? (
              <>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Base imponible IVA 16%:</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: inv.baseGeneralMinor, currency: inv.currency })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">IVA (16%):</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: inv.ivaGeneralMinor, currency: inv.currency })}
                  </span>
                </div>
              </>
            ) : null}
            {inv.baseReducedMinor > 0 ? (
              <>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">Base imponible IVA 8%:</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: inv.baseReducedMinor, currency: inv.currency })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-foreground-muted">IVA (8%):</span>
                  <span className="tabular-nums">
                    {formatMoney({ amountMinor: inv.ivaReducedMinor, currency: inv.currency })}
                  </span>
                </div>
              </>
            ) : null}

            <div className="flex justify-between border-t border-border pt-1.5">
              <span className="text-foreground-muted">Subtotal:</span>
              <span className="tabular-nums font-medium">
                {formatMoney({ amountMinor: inv.subtotalMinor, currency: inv.currency })}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-foreground-muted">Total IVA:</span>
              <span className="tabular-nums font-medium">
                {formatMoney({ amountMinor: inv.ivaTotalMinor, currency: inv.currency })}
              </span>
            </div>
            <div className="flex justify-between border-t border-border pt-1.5 text-sm font-semibold">
              <span>Total:</span>
              <span data-testid="invoice-total-display" className="tabular-nums">
                {formatMoney({ amountMinor: inv.totalMinor, currency: inv.currency })}
              </span>
            </div>

            {inv.currency === "USD" && inv.vesEquivalentTotalMinor !== null ? (
              <div
                data-testid="invoice-ves-equivalent"
                className="mt-2 space-y-1 rounded-sm border border-border bg-surface p-2 text-xs"
              >
                <div className="font-medium text-foreground">
                  Equivalente en Bs. (tasa BCV congelada)
                </div>
                {inv.vesEquivalentSubtotalMinor !== null ? (
                  <div className="flex justify-between text-foreground-muted">
                    <span>Subtotal equiv.:</span>
                    <span className="tabular-nums">
                      {formatMoney({
                        amountMinor: inv.vesEquivalentSubtotalMinor,
                        currency: "VES",
                      })}
                    </span>
                  </div>
                ) : null}
                {inv.vesEquivalentIvaTotalMinor !== null ? (
                  <div className="flex justify-between text-foreground-muted">
                    <span>IVA equiv.:</span>
                    <span className="tabular-nums">
                      {formatMoney({
                        amountMinor: inv.vesEquivalentIvaTotalMinor,
                        currency: "VES",
                      })}
                    </span>
                  </div>
                ) : null}
                <div className="flex justify-between font-semibold text-foreground">
                  <span>Total equivalente en Bs.:</span>
                  <span className="tabular-nums">
                    {formatMoney({
                      amountMinor: inv.vesEquivalentTotalMinor,
                      currency: "VES",
                    })}
                  </span>
                </div>
              </div>
            ) : null}
          </div>
        </div>

        {/* Footer non-fiscal disclaimer */}
        <div className="border-t border-border pt-3 text-center text-xs text-foreground-muted">
          Este documento no constituye factura fiscal ni documento equivalente autorizado por el
          SENIAT. Emitido únicamente para control interno y cobranza administrativa.
        </div>
      </article>
    </section>
  );
}
