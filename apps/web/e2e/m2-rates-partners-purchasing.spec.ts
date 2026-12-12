import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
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

test.describe("Milestone 2: BCV Rates, Partners, Purchasing & Kardex", () => {
  test("records BCV rate, creates supplier, issues USD + VES POs & Goods Receipts, and verifies Kardex weighted average cost", async ({
    page,
  }) => {
    await signIn(page, "admin@cuadre.test");
    await expect(page).toHaveURL(/\/products$/);

    // Create a clean product with zero opening stock so weighted average cost is exact ($6.00)
    await page.getByRole("button", { name: "Nuevo producto" }).click();
    await page.getByLabel("Código / SKU").fill("M2-CAC-001");
    await page.getByLabel("Nombre").fill("Cacao en Polvo M2 500 g");
    await page.getByLabel("Precio de venta (USD)").fill("9,50");
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("tr", { hasText: "M2-CAC-001" })).toBeVisible();

    // 1. Record a BCV rate for tomorrow (+1 day ahead) and verify 8-decimal es-VE formatting
    await page.getByRole("link", { name: "Tasas BCV" }).click();
    await expect(page).toHaveURL(/\/exchange-rates$/);
    await expect(page.getByRole("heading", { name: "Tasas BCV" })).toBeVisible();

    const tomorrow = addDaysToIsoDate(todayVenezuelaIsoDate(), 1);
    await page.getByRole("button", { name: "Registrar tasa BCV" }).click();
    await page.getByLabel("Fecha").fill(tomorrow);
    await page.getByLabel("Tasa BCV (Bs. por 1 $)").fill("42,125");
    await page.getByRole("button", { name: "Registrar tasa" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText("Bs. 42,12500000")).toBeVisible();

    // 2. Create a new Supplier with valid Venezuelan RIF
    await page.getByRole("link", { name: "Terceros" }).click();
    await expect(page).toHaveURL(/\/partners$/);
    await expect(page.getByRole("heading", { name: "Terceros" })).toBeVisible();

    await page.getByRole("button", { name: "Nuevo tercero" }).click();
    await page.getByLabel("RIF").fill("J-30123456-1");
    await page.getByLabel("Razón social").fill("Inversiones Cordillera C.A.");
    await page.getByRole("button", { name: "Crear tercero" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const supplierRow = page.locator("tr", { hasText: "J-30123456-1" });
    await expect(supplierRow).toBeVisible();
    await expect(supplierRow).toContainText("Inversiones Cordillera C.A.");
    await expect(supplierRow).toContainText("Proveedor");

    // 3. Create & Issue USD Purchase Order: 10 units of M2-CAC-001 @ $ 5,00 (excl IVA)
    await page.getByRole("link", { name: "Órdenes de compra" }).click();
    await expect(page).toHaveURL(/\/purchase-orders$/);

    await page.getByRole("button", { name: "Nueva orden de compra" }).click();
    await page
      .getByLabel("Proveedor")
      .selectOption({ label: "Inversiones Cordillera C.A. (J-30123456-1)" });
    await page.getByLabel("Moneda del documento").selectOption("USD");
    await page
      .locator("#po-line-product-0")
      .selectOption({ label: "M2-CAC-001 — Cacao en Polvo M2 500 g (Unidad)" });
    await page.locator("#po-line-qty-0").fill("10");
    await page.locator("#po-line-cost-0").fill("5,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const po1Row = page
      .locator("tr", { hasText: "Inversiones Cordillera C.A." })
      .filter({ hasText: "$ 58,00" });
    await expect(po1Row).toBeVisible();
    const po1Number = (await po1Row.locator("td").first().innerText()).trim();
    await po1Row.getByRole("button", { name: `Emitir ${po1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(po1Row).toContainText("Emitido");

    // 4. Create & Issue VES Purchase Order: 10 units of M2-CAC-001 @ Bs. 280,00 (at today's rate 40,00 = $ 7,00/unit)
    await page.getByRole("button", { name: "Nueva orden de compra" }).click();
    await page
      .getByLabel("Proveedor")
      .selectOption({ label: "Inversiones Cordillera C.A. (J-30123456-1)" });
    await page.getByLabel("Moneda del documento").selectOption("VES");
    await page
      .locator("#po-line-product-0")
      .selectOption({ label: "M2-CAC-001 — Cacao en Polvo M2 500 g (Unidad)" });
    await page.locator("#po-line-qty-0").fill("10");
    await page.locator("#po-line-cost-0").fill("280,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const po2Row = page
      .locator("tr", { hasText: "Inversiones Cordillera C.A." })
      .filter({ hasText: "VES" });
    await expect(po2Row).toBeVisible();
    const po2Number = (await po2Row.locator("td").first().innerText()).trim();
    await po2Row.getByRole("button", { name: `Emitir ${po2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(po2Row).toContainText("Emitido");

    // 5. Create & Issue Goods Receipts for PO1 (USD) and PO2 (VES)
    await page.getByRole("link", { name: "Recepciones" }).click();
    await expect(page).toHaveURL(/\/goods-receipts$/);

    // GR 1 (USD)
    await page.getByRole("button", { name: "Nueva recepción" }).click();
    await page
      .getByLabel("Orden de compra")
      .selectOption({ label: `${po1Number} — Inversiones Cordillera C.A. (USD)` });
    await page.getByLabel("N.º de factura del proveedor").fill("FAC-USD-001");
    await page.getByLabel("N.º de control").fill("00-000101");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const gr1Row = page.locator("tr", { hasText: "FAC-USD-001" });
    await expect(gr1Row).toBeVisible();
    const gr1Number = (await gr1Row.locator("td").first().innerText()).trim();
    await gr1Row.getByRole("button", { name: `Emitir ${gr1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(gr1Row).toContainText("Emitido");
    await expect(gr1Row).toContainText("$ 58,00");

    // GR 2 (VES -> converted at today's 40,00000000 BCV rate -> $ 70,00 excl IVA!)
    await page.getByRole("button", { name: "Nueva recepción" }).click();
    await page
      .getByLabel("Orden de compra")
      .selectOption({ label: `${po2Number} — Inversiones Cordillera C.A. (VES)` });
    await page.getByLabel("N.º de factura del proveedor").fill("FAC-VES-002");
    await page.getByLabel("N.º de control").fill("00-000102");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const gr2Row = page.locator("tr", { hasText: "FAC-VES-002" });
    await expect(gr2Row).toBeVisible();
    const gr2Number = (await gr2Row.locator("td").first().innerText()).trim();
    await gr2Row.getByRole("button", { name: `Emitir ${gr2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(gr2Row).toContainText("Emitido");

    // 6. Verify Kardex for M2-CAC-001: 20 units on hand, $ 6,00 weighted average cost, $ 120,00 total value!
    await page.getByRole("link", { name: "Kardex" }).click();
    await expect(page).toHaveURL(/\/kardex$/);

    const cacOption = await page
      .locator("#kardex-product-select option", { hasText: "M2-CAC-001" })
      .getAttribute("value");
    expect(cacOption).toBeTruthy();
    if (cacOption) {
      await page.locator("#kardex-product-select").selectOption(cacOption);
    }

    await expect(page.getByTestId("kardex-on-hand")).toContainText("20");
    await expect(page.getByTestId("kardex-average-cost")).toContainText("$ 6,00");
    await expect(page.getByTestId("kardex-total-value")).toContainText("$ 120,00");
    await expect(page.locator("tr", { hasText: gr1Number })).toContainText("$ 50,00");
    await expect(page.locator("tr", { hasText: gr2Number })).toContainText("$ 70,00");
  });
});
