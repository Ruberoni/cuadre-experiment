import type { CurrentUser, ExchangeRateDto } from "@cuadre/contracts";
import { formatRateCanonical, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Lock, Pencil, Plus } from "lucide-react";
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
import { canWriteExchangeRates } from "@/features/shell/navigation";
import {
  ApiRequestError,
  fetchExchangeRates,
  recordExchangeRateApi,
  updateExchangeRateApi,
} from "@/lib/api";
import { formatDateEsVe, formatRateStringEsVe, parseRateInputEsVe } from "@/lib/format";
import { FIELD_VALIDATION_MESSAGES, getApiErrorMessage } from "@/messages";

export type ExchangeRatesScreenProps = {
  readonly user: CurrentUser;
};

export function ExchangeRatesScreen({ user }: ExchangeRatesScreenProps) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingRate, setEditingRate] = useState<ExchangeRateDto | null>(null);
  const [effectiveDate, setEffectiveDate] = useState(() => todayVenezuelaIsoDate());
  const [rateInput, setRateInput] = useState("");
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [apiError, setApiError] = useState<string | null>(null);

  const queryClient = useQueryClient();
  const canWrite = canWriteExchangeRates(user.role);

  const ratesQuery = useQuery({
    queryKey: ["exchange-rates"],
    queryFn: fetchExchangeRates,
  });

  useEffect(() => {
    if (!dialogOpen) return;
    setFieldError(null);
    setApiError(null);
    if (editingRate) {
      setEffectiveDate(editingRate.effectiveDate);
      setRateInput(formatRateStringEsVe(editingRate.rate));
    } else {
      setEffectiveDate(todayVenezuelaIsoDate());
      setRateInput("");
    }
  }, [dialogOpen, editingRate]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      const parsed = parseRateInputEsVe(rateInput);
      if (!parsed.ok) {
        throw new Error(
          parsed.error === "NON_POSITIVE_RATE"
            ? FIELD_VALIDATION_MESSAGES.rateMustBePositive
            : FIELD_VALIDATION_MESSAGES.rateInvalid,
        );
      }
      const canonical = formatRateCanonical(parsed.value);
      if (editingRate) {
        return updateExchangeRateApi(editingRate.id, { rate: canonical });
      }
      if (!effectiveDate) {
        throw new Error(FIELD_VALIDATION_MESSAGES.dateRequired);
      }
      return recordExchangeRateApi({ effectiveDate, rate: canonical });
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["exchange-rates"] });
      setDialogOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError) {
        const issueCode = err.issues?.[0]?.code;
        setApiError(getApiErrorMessage(issueCode ?? err.code));
      } else if (err instanceof Error) {
        setFieldError(err.message);
      } else {
        setApiError(getApiErrorMessage("UNKNOWN_ERROR"));
      }
    },
  });

  const openCreate = () => {
    setEditingRate(null);
    setDialogOpen(true);
  };

  const openEdit = useCallback((item: ExchangeRateDto) => {
    setEditingRate(item);
    setDialogOpen(true);
  }, []);

  const columns = useMemo<ColumnDef<ExchangeRateDto, unknown>[]>(() => {
    const base: ColumnDef<ExchangeRateDto, unknown>[] = [
      {
        accessorKey: "effectiveDate",
        header: "Fecha",
        cell: ({ row }) => (
          <span className="font-medium tabular-nums text-foreground">
            {formatDateEsVe(row.original.effectiveDate)}
          </span>
        ),
      },
      {
        accessorKey: "rate",
        header: () => <span className="block text-right">Tasa BCV (Bs. / $)</span>,
        cell: ({ row }) => (
          <span className="block text-right font-mono text-xs font-medium tabular-nums text-foreground">
            Bs. {formatRateStringEsVe(row.original.rate)}
          </span>
        ),
      },
      {
        accessorKey: "frozen",
        header: "Estado",
        cell: ({ row }) =>
          row.original.frozen ? (
            <Badge variant="default" className="gap-1">
              <Lock className="h-3 w-3" aria-hidden="true" />
              <span>Congelada</span>
            </Badge>
          ) : (
            <Badge variant="success">Editable</Badge>
          ),
      },
    ];

    if (canWrite) {
      base.push({
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) => (
          <div className="flex justify-end">
            {row.original.frozen ? (
              <span className="text-xs text-foreground-muted">Congelada</span>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openEdit(row.original)}
                aria-label={`Editar tasa ${formatDateEsVe(row.original.effectiveDate)}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Editar</span>
              </Button>
            )}
          </div>
        ),
      });
    }

    return base;
  }, [canWrite, openEdit]);

  const errorMessage =
    ratesQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(ratesQuery.error.code)
      : ratesQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="exchange-rates-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="exchange-rates-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Tasas BCV
          </h1>
          <p className="text-xs text-foreground-muted">
            Tasa oficial del Banco Central de Venezuela (Bs. por 1 $, 8 decimales). Se congela al
            emitir documentos.
          </p>
        </div>

        {canWrite ? (
          <Button onClick={openCreate}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>Registrar tasa BCV</span>
          </Button>
        ) : null}
      </div>

      {errorMessage ? <Alert variant="destructive">{errorMessage}</Alert> : null}

      {ratesQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando tasas BCV...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={ratesQuery.data?.items ?? []}
          emptyMessage="No hay tasas BCV registradas."
        />
      )}

      {canWrite ? (
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{editingRate ? "Editar tasa BCV" : "Registrar tasa BCV"}</DialogTitle>
              <DialogDescription>
                Ingresa la tasa publicada por el BCV (hasta 8 decimales). Puedes registrar fechas
                hasta 7 días hacia adelante.
              </DialogDescription>
            </DialogHeader>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                setFieldError(null);
                setApiError(null);
                saveMutation.mutate();
              }}
              className="space-y-4"
            >
              {apiError ? <Alert variant="destructive">{apiError}</Alert> : null}

              <div className="space-y-1.5">
                <Label htmlFor="bcv-date">Fecha</Label>
                <Input
                  id="bcv-date"
                  type="date"
                  value={effectiveDate}
                  onChange={(e) => setEffectiveDate(e.target.value)}
                  disabled={Boolean(editingRate)}
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="bcv-rate">Tasa BCV (Bs. por 1 $)</Label>
                <Input
                  id="bcv-rate"
                  type="text"
                  inputMode="decimal"
                  placeholder="40,25000000"
                  value={rateInput}
                  onChange={(e) => setRateInput(e.target.value)}
                  className="text-right font-mono tabular-nums"
                  aria-invalid={fieldError ? "true" : undefined}
                  required
                />
                {fieldError ? (
                  <p className="text-xs text-destructive" role="alert">
                    {fieldError}
                  </p>
                ) : null}
              </div>

              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setDialogOpen(false)}
                  disabled={saveMutation.isPending}
                >
                  Cancelar
                </Button>
                <Button type="submit" disabled={saveMutation.isPending}>
                  {saveMutation.isPending
                    ? "Guardando..."
                    : editingRate
                      ? "Guardar cambios"
                      : "Registrar tasa"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      ) : null}
    </section>
  );
}
