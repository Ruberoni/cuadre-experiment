import type { CurrentUser, PartnerDto, PartnerType } from "@cuadre/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ColumnDef } from "@tanstack/react-table";
import { Pencil, Plus, Search } from "lucide-react";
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
import { canWriteCustomers, canWriteSuppliers } from "@/features/shell/navigation";
import { ApiRequestError, createPartnerApi, fetchPartners, updatePartnerApi } from "@/lib/api";
import { FIELD_VALIDATION_MESSAGES, getApiErrorMessage } from "@/messages";

export type PartnersScreenProps = {
  readonly user: CurrentUser;
};

export function PartnersScreen({ user }: PartnersScreenProps) {
  const canSuppliers = canWriteSuppliers(user.role);
  const canCustomers = canWriteCustomers(user.role);
  const canBoth = canSuppliers && canCustomers;

  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState<PartnerType | "all">("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editing, setEditing] = useState<PartnerDto | null>(null);

  const [rif, setRif] = useState("");
  const [legalName, setLegalName] = useState("");
  const [isSupplier, setIsSupplier] = useState(canSuppliers);
  const [isCustomer, setIsCustomer] = useState(!canSuppliers && canCustomers);
  const [address, setAddress] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  const queryClient = useQueryClient();

  const partnersQuery = useQuery({
    queryKey: ["partners", search, typeFilter],
    queryFn: () =>
      fetchPartners({
        search,
        ...(typeFilter !== "all" ? { type: typeFilter } : {}),
      }),
  });

  useEffect(() => {
    if (!dialogOpen) return;
    setFormError(null);
    if (editing) {
      setRif(editing.rif);
      setLegalName(editing.legalName);
      setIsSupplier(editing.isSupplier);
      setIsCustomer(editing.isCustomer);
      setAddress(editing.address ?? "");
      setPhone(editing.phone ?? "");
      setEmail(editing.email ?? "");
    } else {
      setRif("");
      setLegalName("");
      setIsSupplier(canSuppliers);
      setIsCustomer(!canSuppliers && canCustomers);
      setAddress("");
      setPhone("");
      setEmail("");
    }
  }, [dialogOpen, editing, canSuppliers, canCustomers]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!rif.trim()) throw new Error(FIELD_VALIDATION_MESSAGES.rifRequired);
      if (!legalName.trim()) throw new Error(FIELD_VALIDATION_MESSAGES.legalNameRequired);
      if (!isSupplier && !isCustomer) {
        throw new Error(FIELD_VALIDATION_MESSAGES.partnerRoleRequired);
      }

      const payload = {
        rif: rif.trim(),
        legalName: legalName.trim(),
        isSupplier,
        isCustomer,
        address: address.trim() || null,
        phone: phone.trim() || null,
        email: email.trim() || null,
      };

      if (editing) {
        return updatePartnerApi(editing.id, payload);
      }
      return createPartnerApi(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["partners"] });
      setDialogOpen(false);
    },
    onError: (err) => {
      if (err instanceof ApiRequestError) {
        const firstIssue = err.issues?.[0];
        if (
          firstIssue?.code === "INVALID_RIF_FORMAT" ||
          firstIssue?.code === "INVALID_RIF_CHECK_DIGIT"
        ) {
          setFormError(FIELD_VALIDATION_MESSAGES.rifInvalid);
          return;
        }
        setFormError(getApiErrorMessage(err.code));
      } else if (err instanceof Error) {
        setFormError(err.message);
      } else {
        setFormError(getApiErrorMessage("UNKNOWN_ERROR"));
      }
    },
  });

  const openCreate = () => {
    setEditing(null);
    setDialogOpen(true);
  };

  const openEdit = useCallback((item: PartnerDto) => {
    setEditing(item);
    setDialogOpen(true);
  }, []);

  const canEditItem = useCallback(
    (item: PartnerDto) => {
      if (item.isSupplier && !canSuppliers) return false;
      if (item.isCustomer && !canCustomers) return false;
      return true;
    },
    [canSuppliers, canCustomers],
  );

  const columns = useMemo<ColumnDef<PartnerDto, unknown>[]>(
    () => [
      {
        accessorKey: "rif",
        header: "RIF",
        cell: ({ row }) => (
          <span className="font-mono text-xs font-medium text-foreground">{row.original.rif}</span>
        ),
      },
      {
        accessorKey: "legalName",
        header: "Razón social",
        cell: ({ row }) => (
          <span className="font-medium text-foreground">{row.original.legalName}</span>
        ),
      },
      {
        id: "types",
        header: "Tipo",
        cell: ({ row }) => (
          <div className="flex flex-wrap gap-1">
            {row.original.isSupplier ? <Badge variant="primary">Proveedor</Badge> : null}
            {row.original.isCustomer ? <Badge variant="success">Cliente</Badge> : null}
          </div>
        ),
      },
      {
        accessorKey: "phone",
        header: "Teléfono",
        cell: ({ row }) => (
          <span className="text-xs text-foreground-muted">{row.original.phone ?? "—"}</span>
        ),
      },
      {
        accessorKey: "email",
        header: "Correo electrónico",
        cell: ({ row }) => (
          <span className="text-xs text-foreground-muted">{row.original.email ?? "—"}</span>
        ),
      },
      {
        id: "actions",
        header: () => <span className="block text-right">Acciones</span>,
        cell: ({ row }) =>
          canEditItem(row.original) ? (
            <div className="flex justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => openEdit(row.original)}
                aria-label={`Editar ${row.original.rif}`}
              >
                <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Editar</span>
              </Button>
            </div>
          ) : null,
      },
    ],
    [canEditItem, openEdit],
  );

  const errorMessage =
    partnersQuery.error instanceof ApiRequestError
      ? getApiErrorMessage(partnersQuery.error.code)
      : partnersQuery.error
        ? getApiErrorMessage("UNKNOWN_ERROR")
        : null;

  return (
    <section aria-labelledby="partners-heading" className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1
            id="partners-heading"
            className="text-xl font-semibold tracking-tight text-foreground"
          >
            Terceros
          </h1>
          <p className="text-xs text-foreground-muted">
            Proveedores y clientes registrados por RIF con validación de dígito verificador.
          </p>
        </div>

        <Button onClick={openCreate}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          <span>Nuevo tercero</span>
        </Button>
      </div>

      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="relative w-80">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-foreground-muted"
              aria-hidden="true"
            />
            <Input
              type="search"
              aria-label="Buscar terceros"
              placeholder="Buscar por RIF o razón social..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-8"
            />
          </div>

          {canBoth ? (
            <fieldset
              aria-label="Filtrar por tipo"
              className="flex items-center gap-1 border-0 p-0"
            >
              <Button
                type="button"
                size="sm"
                variant={typeFilter === "all" ? "default" : "outline"}
                aria-pressed={typeFilter === "all"}
                onClick={() => setTypeFilter("all")}
              >
                Todos
              </Button>
              <Button
                type="button"
                size="sm"
                variant={typeFilter === "supplier" ? "default" : "outline"}
                aria-pressed={typeFilter === "supplier"}
                onClick={() => setTypeFilter("supplier")}
              >
                Proveedores
              </Button>
              <Button
                type="button"
                size="sm"
                variant={typeFilter === "customer" ? "default" : "outline"}
                aria-pressed={typeFilter === "customer"}
                onClick={() => setTypeFilter("customer")}
              >
                Clientes
              </Button>
            </fieldset>
          ) : null}
        </div>

        {partnersQuery.data ? (
          <span className="text-xs tabular-nums text-foreground-muted">
            {partnersQuery.data.items.length}{" "}
            {partnersQuery.data.items.length === 1 ? "tercero" : "terceros"}
          </span>
        ) : null}
      </div>

      {errorMessage ? <Alert variant="destructive">{errorMessage}</Alert> : null}

      {partnersQuery.isLoading ? (
        <div className="rounded-md border border-border bg-surface p-8 text-center text-sm text-foreground-muted">
          Cargando terceros...
        </div>
      ) : (
        <DataTable
          columns={columns}
          data={partnersQuery.data?.items ?? []}
          emptyMessage={
            search.trim().length > 0
              ? "No se encontraron terceros para esa búsqueda."
              : "No hay terceros registrados."
          }
        />
      )}

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editing ? "Editar tercero" : "Nuevo tercero"}</DialogTitle>
            <DialogDescription>
              Un tercero se identifica por un único RIF y puede ser proveedor, cliente o ambos.
            </DialogDescription>
          </DialogHeader>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setFormError(null);
              saveMutation.mutate();
            }}
            className="space-y-3"
          >
            {formError ? <Alert variant="destructive">{formError}</Alert> : null}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label htmlFor="partner-rif">RIF</Label>
                <Input
                  id="partner-rif"
                  placeholder="J-00006372-9"
                  value={rif}
                  onChange={(e) => setRif(e.target.value)}
                  className="font-mono uppercase"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="partner-phone">Teléfono</Label>
                <Input
                  id="partner-phone"
                  placeholder="0212-2394500"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="partner-legal-name">Razón social</Label>
              <Input
                id="partner-legal-name"
                placeholder="Distribuidora Ejemplo C.A."
                value={legalName}
                onChange={(e) => setLegalName(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1">
              <span className="text-xs font-medium text-foreground">Tipo de tercero</span>
              <div className="flex items-center gap-4 pt-1">
                {canSuppliers ? (
                  <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={isSupplier}
                      onChange={(e) => setIsSupplier(e.target.checked)}
                      disabled={!canBoth}
                      className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span>Proveedor</span>
                  </label>
                ) : null}
                {canCustomers ? (
                  <label className="flex min-h-6 cursor-pointer items-center gap-2 text-sm text-foreground">
                    <input
                      type="checkbox"
                      checked={isCustomer}
                      onChange={(e) => setIsCustomer(e.target.checked)}
                      disabled={!canBoth}
                      className="h-4 w-4 accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                    <span>Cliente</span>
                  </label>
                ) : null}
              </div>
            </div>

            <div className="space-y-1">
              <Label htmlFor="partner-email">Correo electrónico</Label>
              <Input
                id="partner-email"
                type="email"
                placeholder="contacto@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>

            <div className="space-y-1">
              <Label htmlFor="partner-address">Dirección</Label>
              <Input
                id="partner-address"
                placeholder="Dirección fiscal"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
              />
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
                  : editing
                    ? "Guardar cambios"
                    : "Crear tercero"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </section>
  );
}
