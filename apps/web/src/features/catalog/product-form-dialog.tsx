import {
  IVA_RATES,
  type IvaRate,
  type ProductDto,
  SKU_MAX_LENGTH,
  SKU_PATTERN,
  UNITS_OF_MEASURE,
  type UnitOfMeasure,
} from "@cuadre/contracts";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ApiRequestError, createProductApi, updateProductApi } from "@/lib/api";
import { formatMinorEsVe, parseMoneyInputEsVe } from "@/lib/format";
import {
  FIELD_VALIDATION_MESSAGES,
  getApiErrorMessage,
  IVA_RATE_LABELS,
  UNIT_OF_MEASURE_LABELS,
} from "@/messages";

const productFormSchema = z.object({
  sku: z
    .string()
    .trim()
    .min(1, FIELD_VALIDATION_MESSAGES.skuRequired)
    .max(SKU_MAX_LENGTH, FIELD_VALIDATION_MESSAGES.skuTooLong)
    .transform((v) => v.toUpperCase())
    .refine((v) => SKU_PATTERN.test(v), FIELD_VALIDATION_MESSAGES.skuInvalidFormat),
  name: z
    .string()
    .trim()
    .min(1, FIELD_VALIDATION_MESSAGES.nameRequired)
    .max(120, FIELD_VALIDATION_MESSAGES.nameTooLong),
  unitOfMeasure: z.enum(UNITS_OF_MEASURE),
  salePriceInput: z
    .string()
    .trim()
    .superRefine((val, ctx) => {
      const parsed = parseMoneyInputEsVe(val, "USD");
      if (!parsed.ok) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: FIELD_VALIDATION_MESSAGES.priceInvalid,
        });
        return;
      }
      if (parsed.value.amountMinor <= 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: FIELD_VALIDATION_MESSAGES.priceMustBePositive,
        });
      }
    }),
  ivaRate: z.enum(IVA_RATES),
});

type ProductFormValues = z.infer<typeof productFormSchema>;

export type ProductFormDialogProps = {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly product: ProductDto | null;
};

export function ProductFormDialog({ open, onOpenChange, product }: ProductFormDialogProps) {
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);
  const isEditing = product !== null;

  const form = useForm<ProductFormValues>({
    resolver: zodResolver(productFormSchema),
    defaultValues: {
      sku: "",
      name: "",
      unitOfMeasure: "UNIT",
      salePriceInput: "",
      ivaRate: "GENERAL",
    },
  });

  useEffect(() => {
    if (!open) return;
    setServerError(null);
    if (product) {
      form.reset({
        sku: product.sku,
        name: product.name,
        unitOfMeasure: product.unitOfMeasure,
        salePriceInput: formatMinorEsVe(product.salePriceMinor),
        ivaRate: product.ivaRate,
      });
    } else {
      form.reset({
        sku: "",
        name: "",
        unitOfMeasure: "UNIT",
        salePriceInput: "",
        ivaRate: "GENERAL",
      });
    }
  }, [open, product, form]);

  const mutation = useMutation({
    mutationFn: async (values: ProductFormValues) => {
      const parsedPrice = parseMoneyInputEsVe(values.salePriceInput, "USD");
      if (!parsedPrice.ok || parsedPrice.value.amountMinor <= 0) {
        throw new ApiRequestError(400, "VALIDATION_ERROR");
      }

      const payload = {
        sku: values.sku,
        name: values.name,
        unitOfMeasure: values.unitOfMeasure,
        salePriceMinor: parsedPrice.value.amountMinor,
        ivaRate: values.ivaRate,
      };

      if (product) {
        return updateProductApi(product.id, payload);
      }
      return createProductApi(payload);
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ["products"] });
      onOpenChange(false);
    },
    onError: (error) => {
      if (error instanceof ApiRequestError) {
        setServerError(getApiErrorMessage(error.code));
      } else {
        setServerError(getApiErrorMessage("UNKNOWN_ERROR"));
      }
    },
  });

  function onSubmit(values: ProductFormValues) {
    setServerError(null);
    mutation.mutate(values);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{isEditing ? "Editar producto" : "Nuevo producto"}</DialogTitle>
          <DialogDescription>
            El precio de venta se expresa en dólares ($) sin IVA.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-3.5">
          {serverError ? <Alert variant="destructive">{serverError}</Alert> : null}

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-sku">Código / SKU</Label>
              <Input
                id="product-sku"
                placeholder="HAR-001"
                maxLength={SKU_MAX_LENGTH}
                aria-invalid={form.formState.errors.sku ? "true" : undefined}
                {...form.register("sku")}
              />
              {form.formState.errors.sku ? (
                <p className="text-xs text-destructive">{form.formState.errors.sku.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-unit">Unidad de medida</Label>
              <Controller
                control={form.control}
                name="unitOfMeasure"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(val) => field.onChange(val as UnitOfMeasure)}
                  >
                    <SelectTrigger id="product-unit">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {UNITS_OF_MEASURE.map((unit) => (
                        <SelectItem key={unit} value={unit}>
                          {UNIT_OF_MEASURE_LABELS[unit]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="product-name">Nombre</Label>
            <Input
              id="product-name"
              placeholder="Harina de Maíz Precocida 1 kg"
              maxLength={120}
              aria-invalid={form.formState.errors.name ? "true" : undefined}
              {...form.register("name")}
            />
            {form.formState.errors.name ? (
              <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>
            ) : null}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="product-price">Precio de venta (USD)</Label>
              <MoneyInput
                id="product-price"
                currency="USD"
                placeholder="0,00"
                aria-invalid={form.formState.errors.salePriceInput ? "true" : undefined}
                {...form.register("salePriceInput")}
              />
              {form.formState.errors.salePriceInput ? (
                <p className="text-xs text-destructive">
                  {form.formState.errors.salePriceInput.message}
                </p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="product-iva">Alícuota</Label>
              <Controller
                control={form.control}
                name="ivaRate"
                render={({ field }) => (
                  <Select
                    value={field.value}
                    onValueChange={(val) => field.onChange(val as IvaRate)}
                  >
                    <SelectTrigger id="product-iva">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {IVA_RATES.map((rate) => (
                        <SelectItem key={rate} value={rate}>
                          {IVA_RATE_LABELS[rate]}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                )}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={mutation.isPending}>
              {mutation.isPending
                ? "Guardando..."
                : isEditing
                  ? "Guardar cambios"
                  : "Crear producto"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
