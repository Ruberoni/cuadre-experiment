import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CURRENT_USER_QUERY_KEY } from "@/features/auth/use-current-user";
import { ApiRequestError, fetchCurrentUser, signInWithEmail } from "@/lib/api";
import { FIELD_VALIDATION_MESSAGES, getApiErrorMessage } from "@/messages";

const loginFormSchema = z.object({
  email: z
    .string()
    .trim()
    .min(1, FIELD_VALIDATION_MESSAGES.emailRequired)
    .email(FIELD_VALIDATION_MESSAGES.emailInvalid),
  password: z.string().min(1, FIELD_VALIDATION_MESSAGES.passwordRequired),
});

type LoginFormValues = z.infer<typeof loginFormSchema>;

export function LoginScreen() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [serverError, setServerError] = useState<string | null>(null);

  const form = useForm<LoginFormValues>({
    resolver: zodResolver(loginFormSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  async function onSubmit(values: LoginFormValues) {
    setServerError(null);
    try {
      await signInWithEmail(values.email, values.password);
      const user = await fetchCurrentUser();
      queryClient.setQueryData(CURRENT_USER_QUERY_KEY, user);
      await navigate({ to: "/products" });
    } catch (error) {
      if (error instanceof ApiRequestError) {
        setServerError(getApiErrorMessage(error.code));
      } else {
        setServerError(getApiErrorMessage("UNKNOWN_ERROR"));
      }
    }
  }

  return (
    <div className="flex min-h-screen w-full min-w-[1280px] items-center justify-center bg-background p-6">
      <Card className="w-full max-w-sm">
        <CardHeader>
          <p className="text-xs font-semibold tracking-wider text-primary uppercase">Cuadre</p>
          <CardTitle>Iniciar sesión</CardTitle>
          <CardDescription>Ingresa tus credenciales para acceder al sistema.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="space-y-4">
            {serverError ? <Alert variant="destructive">{serverError}</Alert> : null}

            <div className="space-y-1.5">
              <Label htmlFor="login-email">Correo electrónico</Label>
              <Input
                id="login-email"
                type="email"
                autoComplete="email"
                placeholder="admin@cuadre.test"
                aria-invalid={form.formState.errors.email ? "true" : undefined}
                {...form.register("email")}
              />
              {form.formState.errors.email ? (
                <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>
              ) : null}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="login-password">Contraseña</Label>
              <Input
                id="login-password"
                type="password"
                autoComplete="current-password"
                aria-invalid={form.formState.errors.password ? "true" : undefined}
                {...form.register("password")}
              />
              {form.formState.errors.password ? (
                <p className="text-xs text-destructive">{form.formState.errors.password.message}</p>
              ) : null}
            </div>

            <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>
              {form.formState.isSubmitting ? "Iniciando sesión..." : "Iniciar sesión"}
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
