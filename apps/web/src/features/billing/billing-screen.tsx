import type {
  CurrentUser,
  DocumentCurrency,
  GoodsReceiptDto,
  InvoiceDto,
  PaymentDto,
  ReceiptDto,
} from "@cuadre/contracts";
import {
  compareIsoDates,
  convertMoney,
  divRoundHalfAwayFromZero,
  parseRate,
  todayVenezuelaIsoDate,
} from "@cuadre/shared-kernel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { CheckCircle2, Pencil, Plus, Trash2 } from "lucide-react";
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
import { canAccessPayments, canAccessReceipts } from "@/features/shell/navigation";
import {
  ApiRequestError,
  createPaymentApi,
  createReceiptApi,
  deletePaymentApi,
  deleteReceiptApi,
  fetchExchangeRates,
  fetchGoodsReceipts,
  fetchInvoices,
  fetchPayments,
  fetchReceipts,
  issuePaymentApi,
  issueReceiptApi,
  updatePaymentApi,
  updateReceiptApi,
} from "@/lib/api";
import {
  formatDateEsVe,
  formatMinorEsVe,
  formatMoney,
  formatRateStringEsVe,
  parseMoneyInputEsVe,
} from "@/lib/format";
import { DOCUMENT_STATUS_LABELS, FIELD_VALIDATION_MESSAGES, getApiErrorMessage } from "@/messages";

export type BillingScreenProps = {
  readonly user: CurrentUser;
  readonly initialTab?: "receipts" | "payments" | undefined;
  readonly preselectedInvoiceId?: string | undefined;
  readonly preselectedGoodsReceiptId?: string | undefined;
};

const IGTF_RATE_PERCENT = 3;

export function BillingScreen({
  user,
  initialTab,
  preselectedInvoiceId,
  preselectedGoodsReceiptId,
}: BillingScreenProps) {
  const allowReceipts = canAccessReceipts(user.role);
  const allowPayments = canAccessPayments(user.role);
  const queryClient = useQueryClient();

  const defaultTab: "receipts" | "payments" =
    initialTab === "payments" && allowPayments
      ? "payments"
      : initialTab === "receipts" && allowReceipts
        ? "receipts"
        : allowReceipts
          ? "receipts"
          : "payments";

  const [activeTab, setActiveTab] = useState<"receipts" | "payments">(defaultTab);
  const [actionError, setActionError] = useState<string | null>(null);

  // Receipt dialog state
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const [editingReceipt, setEditingReceipt] = useState<ReceiptDto | null>(null);
  const [confirmIssueReceipt, setConfirmIssueReceipt] = useState<ReceiptDto | null>(null);
  const [rInvoiceId, setRInvoiceId] = useState("");
  const [rDocumentDate, setRDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [rCurrency, setRCurrency] = useState<DocumentCurrency>("USD");
  const [rAmount, setRAmount] = useState("");
  const [rNotes, setRNotes] = useState("");
  const [rFormError, setRFormError] = useState<string | null>(null);

  // Payment dialog state
  const [paymentDialogOpen, setPaymentDialogOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<PaymentDto | null>(null);
  const [confirmIssuePayment, setConfirmIssuePayment] = useState<PaymentDto | null>(null);
  const [pGoodsReceiptId, setPGoodsReceiptId] = useState("");
  const [pDocumentDate, setPDocumentDate] = useState(() => todayVenezuelaIsoDate());
  const [pCurrency, setPCurrency] = useState<DocumentCurrency>("USD");
  const [pAmount, setPAmount] = useState("");
  const [pNotes, setPNotes] = useState("");
  const [pFormError, setPFormError] = useState<string | null>(null);

  const receiptsQuery = useQuery({
    queryKey: ["receipts"],
    queryFn: fetchReceipts,
    enabled: allowReceipts,
  });

  const invoicesQuery = useQuery({
    queryKey: ["invoices"],
    queryFn: fetchInvoices,
    enabled: allowReceipts,
  });

  const paymentsQuery = useQuery({
    queryKey: ["payments"],
    queryFn: fetchPayments,
    enabled: allowPayments,
  });

  const goodsReceiptsQuery = useQuery({
    queryKey: ["goods-receipts"],
    queryFn: fetchGoodsReceipts,
    enabled: allowPayments,
  });

  const ratesQuery = useQuery({
    queryKey: ["exchange-rates"],
    queryFn: fetchExchangeRates,
  });

  const openInvoices: readonly InvoiceDto[] = useMemo(
    () =>
      (invoicesQuery.data?.items ?? []).filter(
        (inv) => inv.status === "ISSUED" && inv.outstandingBalanceMinor > 0,
      ),
    [invoicesQuery.data],
  );

  const openGoodsReceipts: readonly GoodsReceiptDto[] = useMemo(
    () =>
      (goodsReceiptsQuery.data?.items ?? []).filter(
        (gr) => gr.status === "ISSUED" && gr.outstandingBalanceMinor > 0,
      ),
    [goodsReceiptsQuery.data],
  );

  // Handle preselected document navigation from Invoice Detail / Outstanding Balances
  useEffect(() => {
    if (preselectedInvoiceId && allowReceipts) {
      setActiveTab("receipts");
      setEditingReceipt(null);
      setRInvoiceId(preselectedInvoiceId);
      setRDocumentDate(todayVenezuelaIsoDate());
      setRCurrency("USD");
      setRAmount("");
      setRNotes("");
      setRFormError(null);
      setReceiptDialogOpen(true);
    } else if (preselectedGoodsReceiptId && allowPayments) {
      setActiveTab("payments");
      setEditingPayment(null);
      setPGoodsReceiptId(preselectedGoodsReceiptId);
      setPDocumentDate(todayVenezuelaIsoDate());
      setPCurrency("USD");
      setPAmount("");
      setPNotes("");
      setPFormError(null);
      setPaymentDialogOpen(true);
    }
  }, [preselectedInvoiceId, preselectedGoodsReceiptId, allowReceipts, allowPayments]);

  const findEffectiveRate = useCallback(
    (date: string) => {
      const rates = ratesQuery.data?.items ?? [];
      let best: (typeof rates)[number] | null = null;
      for (const r of rates) {
        if (compareIsoDates(r.effectiveDate, date) <= 0) {
          if (!best || compareIsoDates(r.effectiveDate, best.effectiveDate) > 0) {
            best = r;
          }
        }
      }
      return best;
    },
    [ratesQuery.data],
  );

  const selectedInvoice = useMemo(
    () => (invoicesQuery.data?.items ?? []).find((inv) => inv.id === rInvoiceId) ?? null,
    [invoicesQuery.data, rInvoiceId],
  );

  const selectedGoodsReceipt = useMemo(
    () => (goodsReceiptsQuery.data?.items ?? []).find((gr) => gr.id === pGoodsReceiptId) ?? null,
    [goodsReceiptsQuery.data, pGoodsReceiptId],
  );

  // Live IGTF + cross-currency preview for Receipt form
  const receiptPreview = useMemo(() => {
    const parsed = parseMoneyInputEsVe(rAmount, rCurrency);
    if (!parsed.ok || parsed.value.amountMinor <= 0) return null;
    const baseMinor = BigInt(parsed.value.amountMinor);
    const igtfMinor =
      rCurrency === "USD"
        ? divRoundHalfAwayFromZero(baseMinor * BigInt(IGTF_RATE_PERCENT), 100n)
        : 0n;
    const totalChargedMinor = baseMinor + igtfMinor;

    let appliedMinor: number | null = null;
    const targetCurrency = editingReceipt?.invoiceCurrency ?? selectedInvoice?.currency ?? null;
    const effRate = findEffectiveRate(rDocumentDate);
    if (targetCurrency) {
      if (targetCurrency === rCurrency) {
        appliedMinor = Number(baseMinor);
      } else if (effRate) {
        const rateRes = parseRate(effRate.rate);
        if (rateRes.ok) {
          const conv = convertMoney(parsed.value, targetCurrency, rateRes.value);
          if (conv.ok) {
            appliedMinor = conv.value.amountMinor;
          }
        }
      }
    }

    return {
      baseMinor: Number(baseMinor),
      igtfMinor: Number(igtfMinor),
      totalChargedMinor: Number(totalChargedMinor),
      appliedMinor,
      targetCurrency,
      effectiveRate: effRate?.rate ?? null,
    };
  }, [rAmount, rCurrency, rDocumentDate, editingReceipt, selectedInvoice, findEffectiveRate]);

  // Live cross-currency preview for Payment form
  const paymentPreview = useMemo(() => {
    const parsed = parseMoneyInputEsVe(pAmount, pCurrency);
    if (!parsed.ok || parsed.value.amountMinor <= 0) return null;
    const targetCurrency =
      editingPayment?.goodsReceiptCurrency ?? selectedGoodsReceipt?.currency ?? null;
    const effRate = findEffectiveRate(pDocumentDate);
    let appliedMinor: number | null = null;
    if (targetCurrency) {
      if (targetCurrency === pCurrency) {
        appliedMinor = parsed.value.amountMinor;
      } else if (effRate) {
        const rateRes = parseRate(effRate.rate);
        if (rateRes.ok) {
          const conv = convertMoney(parsed.value, targetCurrency, rateRes.value);
          if (conv.ok) {
            appliedMinor = conv.value.amountMinor;
          }
        }
      }
    }
    return {
      amountMinor: parsed.value.amountMinor,
      appliedMinor,
      targetCurrency,
      effectiveRate: effRate?.rate ?? null,
    };
  }, [pAmount, pCurrency, pDocumentDate, editingPayment, selectedGoodsReceipt, findEffectiveRate]);

  const openCreateReceipt = useCallback(() => {
    setEditingReceipt(null);
    setRInvoiceId(openInvoices[0]?.id ?? "");
    setRDocumentDate(todayVenezuelaIsoDate());
    setRCurrency(openInvoices[0]?.currency ?? "USD");
    setRAmount("");
    setRNotes("");
    setRFormError(null);
    setReceiptDialogOpen(true);
  }, [openInvoices]);

  const openEditReceipt = useCallback((r: ReceiptDto) => {
    setEditingReceipt(r);
    setRInvoiceId(r.invoiceId);
    setRDocumentDate(r.documentDate);
    setRCurrency(r.currency);
    setRAmount(formatMinorEsVe(r.amountMinor));
    setRNotes(r.notes ?? "");
    setRFormError(null);
    setReceiptDialogOpen(true);
  }, []);

  const openCreatePayment = useCallback(() => {
    setEditingPayment(null);
    setPGoodsReceiptId(openGoodsReceipts[0]?.id ?? "");
    setPDocumentDate(todayVenezuelaIsoDate());
    setPCurrency(openGoodsReceipts[0]?.currency ?? "USD");
    setPAmount("");
    setPNotes("");
    setPFormError(null);
    setPaymentDialogOpen(true);
  }, [openGoodsReceipts]);

  const openEditPayment = useCallback((p: PaymentDto) => {
    setEditingPayment(p);
    setPGoodsReceiptId(p.goodsReceiptId);
    setPDocumentDate(p.documentDate);
    setPCurrency(p.currency);
    setPAmount(formatMinorEsVe(p.amountMinor));
    setPNotes(p.notes ?? "");
    setPFormError(null);
    setPaymentDialogOpen(true);
  }, []);

  const saveReceiptMutation = useMutation({
    mutationFn: async () => {
      if (!rDocumentDate) throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      const parsed = parseMoneyInputEsVe(rAmount, rCurrency);
      if (!parsed.ok || parsed.value.amountMinor <= 0) {
        throw new Error(FIELD_VALIDATION_MESSAGES.amountInvalid);
      }
      if (editingReceipt) {
        return updateReceiptApi(editingReceipt.id, {
          documentDate: rDocumentDate,
          currency: rCurrency,
          amountMinor: parsed.value.amountMinor,
          notes: rNotes.trim() || null,
        });
      }
      if (!rInvoiceId) throw new Error(FIELD_VALIDATION_MESSAGES.invoiceRequired);
      return createReceiptApi({
        invoiceId: rInvoiceId,
        documentDate: rDocumentDate,
        currency: rCurrency,
        amountMinor: parsed.value.amountMinor,
        notes: rNotes.trim() || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["receipts"] });
      setReceiptDialogOpen(false);
    },
    onError: (err) => {
      setRFormError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : err instanceof Error
            ? err.message
            : getApiErrorMessage("UNKNOWN_ERROR"),
      );
    },
  });

  const issueReceiptMutation = useMutation({
    mutationFn: (id: string) => issueReceiptApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["receipts"] });
      await queryClient.invalidateQueries({ queryKey: ["invoices"] });
      await queryClient.invalidateQueries({ queryKey: ["receivables"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      setConfirmIssueReceipt(null);
      setActionError(null);
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR"),
      );
      setConfirmIssueReceipt(null);
    },
  });

  const deleteReceiptMutation = useMutation({
    mutationFn: (id: string) => deleteReceiptApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["receipts"] });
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

  const savePaymentMutation = useMutation({
    mutationFn: async () => {
      if (!pDocumentDate) throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      const parsed = parseMoneyInputEsVe(pAmount, pCurrency);
      if (!parsed.ok || parsed.value.amountMinor <= 0) {
        throw new Error(FIELD_VALIDATION_MESSAGES.amountInvalid);
      }
      if (editingPayment) {
        return updatePaymentApi(editingPayment.id, {
          documentDate: pDocumentDate,
          currency: pCurrency,
          amountMinor: parsed.value.amountMinor,
          notes: pNotes.trim() || null,
        });
      }
      if (!pGoodsReceiptId) throw new Error(FIELD_VALIDATION_MESSAGES.goodsReceiptRequired);
      return createPaymentApi({
        goodsReceiptId: pGoodsReceiptId,
        documentDate: pDocumentDate,
        currency: pCurrency,
        amountMinor: parsed.value.amountMinor,
        notes: pNotes.trim() || null,
      });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["payments"] });
      setPaymentDialogOpen(false);
    },
    onError: (err) => {
      setPFormError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : err instanceof Error
            ? err.message
            : getApiErrorMessage("UNKNOWN_ERROR"),
      );
    },
  });

  const issuePaymentMutation = useMutation({
    mutationFn: (id: string) => issuePaymentApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["payments"] });
      await queryClient.invalidateQueries({ queryKey: ["goods-receipts"] });
      await queryClient.invalidateQueries({ queryKey: ["payables"] });
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      setConfirmIssuePayment(null);
      setActionError(null);
    },
    onError: (err) => {
      setActionError(
        err instanceof ApiRequestError
          ? getApiErrorMessage(err.code)
          : getApiErrorMessage("UNKNOWN_ERROR"),
      );
      setConfirmIssuePayment(null);
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: (id: string) => deletePaymentApi(id),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["payments"] });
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

  const receiptColumns = useMemo<ColumnDef<ReceiptDto, unknown>[]>(
    () => [
      {
        accessorKey: "receiptNumber",
        header: "Cobro",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs font-medium">
            {row.original.receiptNumber}
          </span>
        ),
      },
      {
        accessorKey: "invoiceNumber",
        header: "Factura",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs">{row.original.invoiceNumber}</span>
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
        accessorKey: "amountMinor",
        header: () => <span className="block text-right">Monto aplicado</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right tabular-nums">
            {formatMoney({
              amountMinor: row.original.amountMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "igtfAmountMinor",
        header: () => <span className="block text-right">IGTF (3%)</span>,
        cell: ({ row }) =>
          row.original.igtfAmountMinor > 0 ? (
            <span className="block whitespace-nowrap text-right font-medium tabular-nums text-warning">
              {formatMoney({
                amountMinor: row.original.igtfAmountMinor,
                currency: row.original.currency,
              })}
            </span>
          ) : (
            <span className="block text-right text-xs text-foreground-muted">—</span>
          ),
      },
      {
        accessorKey: "totalChargedMinor",
        header: () => <span className="block text-right">Total cobrado</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-semibold tabular-nums text-foreground">
            {formatMoney({
              amountMinor: row.original.totalChargedMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "appliedToDocumentMinor",
        header: () => <span className="block text-right">Aplicado a factura</span>,
        cell: ({ row }) =>
          row.original.appliedToDocumentMinor !== null ? (
            <span className="block whitespace-nowrap text-right tabular-nums text-foreground-muted">
              {formatMoney({
                amountMinor: row.original.appliedToDocumentMinor,
                currency: row.original.invoiceCurrency,
              })}
            </span>
          ) : (
            <span className="block text-right text-xs text-foreground-muted">—</span>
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
          const r = row.original;
          if (r.status !== "DRAFT") return null;
          return (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openEditReceipt(r)}
                aria-label={`Editar ${r.receiptNumber}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmIssueReceipt(r)}
                aria-label={`Emitir ${r.receiptNumber}`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Emitir</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => deleteReceiptMutation.mutate(r.id)}
                aria-label={`Eliminar ${r.receiptNumber}`}
                disabled={deleteReceiptMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      },
    ],
    [deleteReceiptMutation, openEditReceipt],
  );

  const paymentColumns = useMemo<ColumnDef<PaymentDto, unknown>[]>(
    () => [
      {
        accessorKey: "paymentNumber",
        header: "Pago",
        cell: ({ row }) => (
          <span className="whitespace-nowrap font-mono text-xs font-medium">
            {row.original.paymentNumber}
          </span>
        ),
      },
      {
        accessorKey: "goodsReceiptNumber",
        header: "Recepción / Fact. prov.",
        cell: ({ row }) => (
          <div>
            <div className="whitespace-nowrap font-mono text-xs font-medium">
              {row.original.goodsReceiptNumber}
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
        accessorKey: "amountMinor",
        header: () => <span className="block text-right">Monto pagado</span>,
        cell: ({ row }) => (
          <span className="block whitespace-nowrap text-right font-semibold tabular-nums">
            {formatMoney({
              amountMinor: row.original.amountMinor,
              currency: row.original.currency,
            })}
          </span>
        ),
      },
      {
        accessorKey: "appliedToDocumentMinor",
        header: () => <span className="block text-right">Aplicado a recepción</span>,
        cell: ({ row }) =>
          row.original.appliedToDocumentMinor !== null ? (
            <span className="block whitespace-nowrap text-right tabular-nums text-foreground-muted">
              {formatMoney({
                amountMinor: row.original.appliedToDocumentMinor,
                currency: row.original.goodsReceiptCurrency,
              })}
            </span>
          ) : (
            <span className="block text-right text-xs text-foreground-muted">—</span>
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
          const p = row.original;
          if (p.status !== "DRAFT") return null;
          return (
            <div className="flex justify-end gap-1">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openEditPayment(p)}
                aria-label={`Editar ${p.paymentNumber}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setConfirmIssuePayment(p)}
                aria-label={`Emitir ${p.paymentNumber}`}
              >
                <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Emitir</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => deletePaymentMutation.mutate(p.id)}
                aria-label={`Eliminar ${p.paymentNumber}`}
                disabled={deletePaymentMutation.isPending}
              >
                <Trash2 className="h-3.5 w-3.5 text-destructive" aria-hidden="true" />
              </Button>
            </div>
          );
        },
      },
    ],
    [deletePaymentMutation, openEditPayment],
  );

  const activeLoadError = activeTab === "receipts" ? receiptsQuery.error : paymentsQuery.error;
  const loadErrorMessage =
    activeLoadError instanceof ApiRequestError
      ? getApiErrorMessage(activeLoadError.code)
      : activeLoadError
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="billing-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 id="billing-heading" className="text-xl font-semibold tracking-tight text-foreground">
            Cobros y pagos
          </h1>
          <p className="text-xs text-foreground-muted">
            Registra cobros contra facturas emitidas (con IGTF 3% adicional en cobros en USD por ser
            Contribuyente especial) y pagos a proveedores contra recepciones de mercancía.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {allowReceipts && activeTab === "receipts" ? (
            <Button onClick={openCreateReceipt}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo cobro</span>
            </Button>
          ) : null}
          {allowPayments && activeTab === "payments" ? (
            <Button onClick={openCreatePayment}>
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>Nuevo pago</span>
            </Button>
          ) : null}
        </div>
      </div>

      {/* Role-filtered tabs */}
      <div
        className="flex gap-2 border-b border-border pb-2"
        role="tablist"
        aria-label="Tipo de operación"
      >
        {allowReceipts ? (
          <Button
            id="billing-tab-receipts"
            role="tab"
            aria-selected={activeTab === "receipts"}
            aria-controls="billing-panel-receipts"
            variant={activeTab === "receipts" ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setActiveTab("receipts");
              setActionError(null);
            }}
          >
            Cobros (clientes)
          </Button>
        ) : null}
        {allowPayments ? (
          <Button
            id="billing-tab-payments"
            role="tab"
            aria-selected={activeTab === "payments"}
            aria-controls="billing-panel-payments"
            variant={activeTab === "payments" ? "default" : "outline"}
            size="sm"
            onClick={() => {
              setActiveTab("payments");
              setActionError(null);
            }}
          >
            Pagos (proveedores)
          </Button>
        ) : null}
      </div>

      {actionError ? <Alert variant="destructive">{actionError}</Alert> : null}
      {loadErrorMessage ? <Alert variant="destructive">{loadErrorMessage}</Alert> : null}

      {activeTab === "receipts" && allowReceipts ? (
        <div role="tabpanel" id="billing-panel-receipts" aria-labelledby="billing-tab-receipts">
          {receiptsQuery.isLoading ? (
            <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
              Cargando cobros...
            </div>
          ) : (
            <DataTable
              columns={receiptColumns}
              data={receiptsQuery.data?.items ?? []}
              emptyMessage="No hay cobros registrados."
            />
          )}
        </div>
      ) : null}

      {activeTab === "payments" && allowPayments ? (
        <div role="tabpanel" id="billing-panel-payments" aria-labelledby="billing-tab-payments">
          {paymentsQuery.isLoading ? (
            <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
              Cargando pagos...
            </div>
          ) : (
            <DataTable
              columns={paymentColumns}
              data={paymentsQuery.data?.items ?? []}
              emptyMessage="No hay pagos registrados."
            />
          )}
        </div>
      ) : null}

      {/* Create / Edit Receipt Dialog */}
      <Dialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingReceipt ? `Editar cobro ${editingReceipt.receiptNumber}` : "Nuevo cobro"}
            </DialogTitle>
            <DialogDescription>
              Un cobro se aplica a una única factura emitida. Los cobros en USD generan IGTF (3%)
              adicional que no reduce el saldo pendiente.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              saveReceiptMutation.mutate();
            }}
            className="space-y-4"
          >
            {rFormError ? <Alert variant="destructive">{rFormError}</Alert> : null}

            {!editingReceipt ? (
              <div className="space-y-1">
                <Label htmlFor="receipt-invoice">Factura emitida</Label>
                <select
                  id="receipt-invoice"
                  value={rInvoiceId}
                  onChange={(e) => {
                    setRInvoiceId(e.target.value);
                    const found = openInvoices.find((i) => i.id === e.target.value);
                    if (found) setRCurrency(found.currency);
                  }}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Selecciona una factura con saldo pendiente...</option>
                  {openInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} — {inv.customerLegalName} (Saldo:{" "}
                      {formatMoney({
                        amountMinor: inv.outstandingBalanceMinor,
                        currency: inv.currency,
                      })}
                      )
                    </option>
                  ))}
                </select>
                {openInvoices.length === 0 ? (
                  <p className="text-xs text-foreground-muted">
                    No hay facturas emitidas con saldo pendiente.
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="rounded-sm border border-border bg-surface-muted p-2.5 text-xs">
                Factura{" "}
                <span className="font-mono font-medium">{editingReceipt.invoiceNumber}</span> —{" "}
                {editingReceipt.customerLegalName} ({editingReceipt.invoiceCurrency})
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="receipt-date">Fecha</Label>
                <Input
                  id="receipt-date"
                  type="date"
                  value={rDocumentDate}
                  max={todayVenezuelaIsoDate()}
                  onChange={(e) => setRDocumentDate(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="receipt-currency">Moneda del cobro</Label>
                <select
                  id="receipt-currency"
                  value={rCurrency}
                  onChange={(e) => setRCurrency(e.target.value as DocumentCurrency)}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="USD">USD ($)</option>
                  <option value="VES">VES (Bs.)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="receipt-amount">Monto a aplicar</Label>
                <MoneyInput
                  id="receipt-amount"
                  currency={rCurrency}
                  value={rAmount}
                  onChange={(e) => setRAmount(e.target.value)}
                  placeholder="0,00"
                />
              </div>
            </div>

            {/* Prominent IGTF & Settlement Preview Box (ADR-006) */}
            <div
              data-testid="receipt-igtf-preview"
              className={
                rCurrency === "USD"
                  ? "space-y-1.5 rounded-sm border border-warning bg-warning-surface p-3 text-xs"
                  : "space-y-1.5 rounded-sm border border-border bg-surface-muted p-3 text-xs"
              }
            >
              {rCurrency === "USD" ? (
                <>
                  <div className="font-semibold text-warning">
                    IGTF 3% aplicable — Cobro en moneda extranjera (Contribuyente especial)
                  </div>
                  <div className="flex justify-between">
                    <span>Monto aplicado a factura:</span>
                    <span className="tabular-nums font-medium">
                      {receiptPreview
                        ? formatMoney({ amountMinor: receiptPreview.baseMinor, currency: "USD" })
                        : "$ 0,00"}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span>IGTF (3% adicional):</span>
                    <span
                      data-testid="receipt-preview-igtf"
                      className="tabular-nums font-semibold text-warning"
                    >
                      {receiptPreview
                        ? formatMoney({ amountMinor: receiptPreview.igtfMinor, currency: "USD" })
                        : "$ 0,00"}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-border pt-1 font-semibold">
                    <span>Total a entregar por el cliente:</span>
                    <span data-testid="receipt-preview-total" className="tabular-nums">
                      {receiptPreview
                        ? formatMoney({
                            amountMinor: receiptPreview.totalChargedMinor,
                            currency: "USD",
                          })
                        : "$ 0,00"}
                    </span>
                  </div>
                  <p className="text-foreground-muted">
                    El IGTF se cobra por encima del monto aplicado y no reduce el saldo pendiente de
                    la factura.
                  </p>
                </>
              ) : (
                <div className="text-foreground-muted">
                  Cobro en moneda nacional (Bs.):{" "}
                  <strong className="text-foreground">sin IGTF</strong>.
                </div>
              )}

              {receiptPreview?.targetCurrency && receiptPreview.targetCurrency !== rCurrency ? (
                <div className="border-t border-border pt-1.5 text-foreground">
                  Conversión estimada a moneda de la factura ({receiptPreview.targetCurrency}):{" "}
                  <strong>
                    {receiptPreview.appliedMinor !== null
                      ? formatMoney({
                          amountMinor: receiptPreview.appliedMinor,
                          currency: receiptPreview.targetCurrency,
                        })
                      : "Sin tasa BCV para la fecha"}
                  </strong>
                  {receiptPreview.effectiveRate
                    ? ` (tasa BCV: Bs. ${formatRateStringEsVe(receiptPreview.effectiveRate)})`
                    : ""}
                </div>
              ) : null}
            </div>

            <div className="space-y-1">
              <Label htmlFor="receipt-notes">Notas / Referencia (opcional)</Label>
              <Input
                id="receipt-notes"
                value={rNotes}
                onChange={(e) => setRNotes(e.target.value)}
                maxLength={500}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setReceiptDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={saveReceiptMutation.isPending}>
                {saveReceiptMutation.isPending ? "Guardando..." : "Guardar borrador"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Create / Edit Payment Dialog */}
      <Dialog open={paymentDialogOpen} onOpenChange={setPaymentDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>
              {editingPayment ? `Editar pago ${editingPayment.paymentNumber}` : "Nuevo pago"}
            </DialogTitle>
            <DialogDescription>
              Un pago se aplica a una única recepción de mercancía emitida. Si se paga en otra
              moneda, se convierte a la tasa BCV congelada del pago.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              savePaymentMutation.mutate();
            }}
            className="space-y-4"
          >
            {pFormError ? <Alert variant="destructive">{pFormError}</Alert> : null}

            {!editingPayment ? (
              <div className="space-y-1">
                <Label htmlFor="payment-gr">Recepción de mercancía emitida</Label>
                <select
                  id="payment-gr"
                  value={pGoodsReceiptId}
                  onChange={(e) => {
                    setPGoodsReceiptId(e.target.value);
                    const found = openGoodsReceipts.find((g) => g.id === e.target.value);
                    if (found) setPCurrency(found.currency);
                  }}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="">Selecciona una recepción con saldo pendiente...</option>
                  {openGoodsReceipts.map((gr) => (
                    <option key={gr.id} value={gr.id}>
                      {gr.receiptNumber} ({gr.supplierInvoiceNumber}) — {gr.supplierLegalName}{" "}
                      (Saldo:{" "}
                      {formatMoney({
                        amountMinor: gr.outstandingBalanceMinor,
                        currency: gr.currency,
                      })}
                      )
                    </option>
                  ))}
                </select>
                {openGoodsReceipts.length === 0 ? (
                  <p className="text-xs text-foreground-muted">
                    No hay recepciones de mercancía emitidas con saldo pendiente.
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="rounded-sm border border-border bg-surface-muted p-2.5 text-xs">
                Recepción{" "}
                <span className="font-mono font-medium">{editingPayment.goodsReceiptNumber}</span> —{" "}
                {editingPayment.supplierLegalName} ({editingPayment.goodsReceiptCurrency})
              </div>
            )}

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label htmlFor="payment-date">Fecha</Label>
                <Input
                  id="payment-date"
                  type="date"
                  value={pDocumentDate}
                  max={todayVenezuelaIsoDate()}
                  onChange={(e) => setPDocumentDate(e.target.value)}
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="payment-currency">Moneda del pago</Label>
                <select
                  id="payment-currency"
                  value={pCurrency}
                  onChange={(e) => setPCurrency(e.target.value as DocumentCurrency)}
                  className="flex h-8 w-full rounded-sm border border-border-strong bg-surface px-2.5 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <option value="USD">USD ($)</option>
                  <option value="VES">VES (Bs.)</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label htmlFor="payment-amount">Monto a pagar</Label>
                <MoneyInput
                  id="payment-amount"
                  currency={pCurrency}
                  value={pAmount}
                  onChange={(e) => setPAmount(e.target.value)}
                  placeholder="0,00"
                />
              </div>
            </div>

            {paymentPreview?.targetCurrency && paymentPreview.targetCurrency !== pCurrency ? (
              <div className="rounded-sm border border-border bg-surface-muted p-3 text-xs text-foreground">
                Conversión estimada a moneda de la recepción ({paymentPreview.targetCurrency}):{" "}
                <strong>
                  {paymentPreview.appliedMinor !== null
                    ? formatMoney({
                        amountMinor: paymentPreview.appliedMinor,
                        currency: paymentPreview.targetCurrency,
                      })
                    : "Sin tasa BCV para la fecha"}
                </strong>
                {paymentPreview.effectiveRate
                  ? ` (tasa BCV: Bs. ${formatRateStringEsVe(paymentPreview.effectiveRate)})`
                  : ""}
              </div>
            ) : null}

            <div className="space-y-1">
              <Label htmlFor="payment-notes">Notas / Referencia (opcional)</Label>
              <Input
                id="payment-notes"
                value={pNotes}
                onChange={(e) => setPNotes(e.target.value)}
                maxLength={500}
              />
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setPaymentDialogOpen(false)}>
                Cancelar
              </Button>
              <Button type="submit" disabled={savePaymentMutation.isPending}>
                {savePaymentMutation.isPending ? "Guardando..." : "Guardar borrador"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Confirm Issue Receipt Dialog */}
      <Dialog
        open={Boolean(confirmIssueReceipt)}
        onOpenChange={(open) => !open && setConfirmIssueReceipt(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emitir cobro {confirmIssueReceipt?.receiptNumber}</DialogTitle>
            <DialogDescription>
              Al emitir el cobro se congelará la tasa BCV y se descontará el monto aplicado del
              saldo pendiente de la factura {confirmIssueReceipt?.invoiceNumber}.
              {confirmIssueReceipt && confirmIssueReceipt.igtfAmountMinor > 0
                ? ` Se cobrarán ${formatMoney({ amountMinor: confirmIssueReceipt.igtfAmountMinor, currency: "USD" })} adicionales por concepto de IGTF (3%), para un total entregado de ${formatMoney({ amountMinor: confirmIssueReceipt.totalChargedMinor, currency: "USD" })}.`
                : ""}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmIssueReceipt(null)}>
              Cancelar
            </Button>
            <Button
              disabled={issueReceiptMutation.isPending}
              onClick={() =>
                confirmIssueReceipt && issueReceiptMutation.mutate(confirmIssueReceipt.id)
              }
            >
              {issueReceiptMutation.isPending ? "Emitiendo..." : "Emitir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirm Issue Payment Dialog */}
      <Dialog
        open={Boolean(confirmIssuePayment)}
        onOpenChange={(open) => !open && setConfirmIssuePayment(null)}
      >
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Emitir pago {confirmIssuePayment?.paymentNumber}</DialogTitle>
            <DialogDescription>
              Al emitir el pago se congelará la tasa BCV y se descontará del saldo pendiente por
              pagar de la recepción {confirmIssuePayment?.goodsReceiptNumber}. Esta acción es
              inmutable.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setConfirmIssuePayment(null)}>
              Cancelar
            </Button>
            <Button
              disabled={issuePaymentMutation.isPending}
              onClick={() =>
                confirmIssuePayment && issuePaymentMutation.mutate(confirmIssuePayment.id)
              }
            >
              {issuePaymentMutation.isPending ? "Emitiendo..." : "Emitir"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
