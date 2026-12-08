import { expect, test } from "@playwright/test";

const DEMO_PASSWORD = "cuadre-demo-2026";

async function signIn(
  page: import("@playwright/test").Page,
  email: string,
  password = DEMO_PASSWORD,
) {
  await page.goto("/login");
  await page.getByLabel("Correo electrónico").fill(email);
  await page.getByLabel("Contraseña").fill(password);
  await page.getByRole("button", { name: "Iniciar sesión" }).click();
}

test.describe("Milestone 1: Auth, Role Enforcement & Catalog", () => {
  test("redirects unauthenticated user, rejects invalid credentials, signs in as admin and signs out", async ({
    page,
  }) => {
    await page.goto("/products");
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();

    // Invalid credentials
    await signIn(page, "admin@cuadre.test", "wrong-password");
    await expect(page.getByRole("alert")).toContainText(
      "Correo electrónico o contraseña incorrectos.",
    );

    // Valid admin sign-in
    await signIn(page, "admin@cuadre.test");
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByRole("heading", { name: "Productos" })).toBeVisible();
    await expect(page.getByText("Administrador", { exact: true })).toBeVisible();
    await expect(page.getByText("HAR-001")).toBeVisible();

    // Sign out
    await page.getByRole("button", { name: "Cerrar sesión" }).click();
    await expect(page).toHaveURL(/\/login$/);
  });

  test("enforces read-only products view and API 403 for non-admin role (sales)", async ({
    page,
  }) => {
    await signIn(page, "ventas@cuadre.test");
    await expect(page).toHaveURL(/\/products$/);
    await expect(page.getByText("Ventas", { exact: true })).toBeVisible();
    await expect(page.getByText("HAR-001")).toBeVisible();

    // UI hides write actions
    await expect(page.getByRole("button", { name: "Nuevo producto" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Editar/ })).toHaveCount(0);

    // Direct API write attempt returns 403
    const status = await page.evaluate(async () => {
      const res = await fetch("/api/products", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: "FORBID-1",
          name: "Intento no autorizado",
          unitOfMeasure: "UNIT",
          salePriceMinor: 500,
          ivaRate: "GENERAL",
        }),
      });
      return res.status;
    });
    expect(status).toBe(403);
  });

  test("admin creates, lists, edits a product with es-VE formatting and sees duplicate SKU error", async ({
    page,
  }) => {
    await signIn(page, "admin@cuadre.test");
    await expect(page).toHaveURL(/\/products$/);

    // Create product
    await page.getByRole("button", { name: "Nuevo producto" }).click();
    await expect(page.getByRole("heading", { name: "Nuevo producto" })).toBeVisible();

    await page.getByLabel("Código / SKU").fill("pol-900");
    await page.getByLabel("Nombre").fill("Polenta Precocida 500 g");
    await page.getByLabel("Precio de venta (USD)").fill("2,75");

    await page.getByLabel("Alícuota").click();
    await page.getByRole("option", { name: "Reducida (8%)" }).click();

    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Verify row rendered with uppercase SKU, es-VE price, and IVA 8%
    const row = page.locator("tr", { hasText: "POL-900" });
    await expect(row).toBeVisible();
    await expect(row).toContainText("Polenta Precocida 500 g");
    await expect(row).toContainText("$ 2,75");
    await expect(row).toContainText("IVA 8%");

    // Persist across reload
    await page.reload();
    await expect(page.locator("tr", { hasText: "POL-900" })).toContainText("$ 2,75");

    // Edit product
    await page.getByRole("button", { name: "Editar POL-900" }).click();
    await expect(page.getByRole("heading", { name: "Editar producto" })).toBeVisible();
    await page.getByLabel("Nombre").fill("Polenta Precocida Premium 500 g");
    await page.getByLabel("Precio de venta (USD)").fill("3,10");
    await page.getByLabel("Alícuota").click();
    await page.getByRole("option", { name: "General (16%)" }).click();
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const updatedRow = page.locator("tr", { hasText: "POL-900" });
    await expect(updatedRow).toContainText("Polenta Precocida Premium 500 g");
    await expect(updatedRow).toContainText("$ 3,10");
    await expect(updatedRow).toContainText("IVA 16%");

    // Duplicate SKU error handling
    await page.getByRole("button", { name: "Nuevo producto" }).click();
    await page.getByLabel("Código / SKU").fill("POL-900");
    await page.getByLabel("Nombre").fill("Otro producto");
    await page.getByLabel("Precio de venta (USD)").fill("1,00");
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Ya existe un producto con ese código / SKU.",
    );
  });
});
