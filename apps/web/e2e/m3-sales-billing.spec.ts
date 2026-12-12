import { todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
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

test.describe("Milestone 3: Sales Orders, USD & VES Invoices, Outbound Kardex, Receipts with IGTF, Payments & Balances", () => {
  test("runs full flow from Sales Order -> USD & VES Invoices -> Print View -> Outbound Kardex -> Partial USD+VES Receipts with IGTF -> Supplier Payment -> Outstanding Balances", async ({
    page,
  }) => {
    await signIn(page, "admin@cuadre.test");
    await expect(page).toHaveURL(/\/products$/);

    // Create a clean exempt product and seed 20 units @ $1.00 USD = $20.00 payable via API
    // so this spec stays fully deterministic alongside the seeded demo dataset.
    const today = todayVenezuelaIsoDate();
    const setup = await page.evaluate(async (docDate: string) => {
      const prodRes = await fetch("/api/products", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sku: "M3-HAR-001",
          name: "Harina M3 Prueba 1 kg",
          unitOfMeasure: "UNIT",
          salePriceMinor: 145,
          ivaRate: "EXEMPT",
        }),
      });
      const har = ((await prodRes.json()) as { item: { id: string; sku: string } }).item;

      const partnersRes = await fetch("/api/partners", { credentials: "include" });
      const partners = (
        (await partnersRes.json()) as {
          items: { id: string; rif: string; isSupplier: boolean; isCustomer: boolean }[];
        }
      ).items;
      const supplier = partners.find((p) => p.isSupplier);
      if (!supplier) throw new Error("Supplier not found");

      const poRes = await fetch("/api/purchase-orders", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: supplier.id,
          currency: "USD",
          documentDate: docDate,
          lines: [{ productId: har.id, quantityMilli: 20_000, unitCostMinor: 100 }],
        }),
      });
      const po = (
        (await poRes.json()) as {
          item: { id: string; lines: { id: string }[] };
        }
      ).item;
      await fetch(`/api/purchase-orders/${po.id}/issue`, {
        method: "POST",
        credentials: "include",
      });

      const grRes = await fetch("/api/goods-receipts", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          purchaseOrderId: po.id,
          documentDate: docDate,
          supplierInvoiceNumber: "PROV-M3-001",
          controlNumber: "00-M3-001",
          lines: [
            {
              purchaseOrderLineId: po.lines[0]?.id,
              receivedQuantityMilli: 20_000,
              unitCostMinor: 100,
            },
          ],
        }),
      });
      const gr = ((await grRes.json()) as { item: { id: string; receiptNumber: string } }).item;
      await fetch(`/api/goods-receipts/${gr.id}/issue`, {
        method: "POST",
        credentials: "include",
      });
      return { grNumber: gr.receiptNumber };
    }, today);

    // 1. Sales Orders: create & issue SO 1 (10 x M3-HAR-001 @ $10,00 = $100,00) and SO 2 (5 x M3-HAR-001 @ $2,00 = $10,00)
    await page.getByRole("link", { name: "Pedidos" }).click();
    await expect(page).toHaveURL(/\/sales-orders$/);
    await expect(page.getByRole("heading", { name: "Pedidos" })).toBeVisible();

    // SO 1
    await page.getByRole("button", { name: "Nuevo pedido" }).click();
    await page
      .getByLabel("Cliente")
      .selectOption({ label: "Supermercados El Ávila C.A. (G-20000110-0)" });
    const harOptionSo1 = await page
      .locator("#so-line-product-0 option", { hasText: "M3-HAR-001" })
      .getAttribute("value");
    expect(harOptionSo1).toBeTruthy();
    if (harOptionSo1) {
      await page.locator("#so-line-product-0").selectOption(harOptionSo1);
    }
    // Verify product sale price auto-populated ($ 1,45), then override to $ 10,00
    await expect(page.locator("#so-line-price-0")).toHaveValue("1,45");
    await page.locator("#so-line-qty-0").fill("10");
    await page.locator("#so-line-price-0").fill("10,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const so1Row = page
      .locator("tr", { hasText: "Supermercados El Ávila C.A." })
      .filter({ hasText: "$ 100,00" })
      .first();
    await expect(so1Row).toBeVisible();
    const so1Number = (await so1Row.locator("td").first().innerText()).trim();
    await so1Row.getByRole("button", { name: `Emitir ${so1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(so1Row).toContainText("Emitido");

    // SO 2
    await page.getByRole("button", { name: "Nuevo pedido" }).click();
    await page
      .getByLabel("Cliente")
      .selectOption({ label: "Supermercados El Ávila C.A. (G-20000110-0)" });
    if (harOptionSo1) {
      await page.locator("#so-line-product-0").selectOption(harOptionSo1);
    }
    await page.locator("#so-line-qty-0").fill("5");
    await page.locator("#so-line-price-0").fill("2,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const so2Row = page
      .locator("tr", { hasText: "Supermercados El Ávila C.A." })
      .filter({ hasText: "$ 10,00" })
      .first();
    await expect(so2Row).toBeVisible();
    const so2Number = (await so2Row.locator("td").first().innerText()).trim();
    await so2Row.getByRole("button", { name: `Emitir ${so2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(so2Row).toContainText("Emitido");

    // 2. Invoices: create & issue USD Invoice and VES Invoice
    await page.getByRole("link", { name: "Facturas" }).click();
    await expect(page).toHaveURL(/\/invoices$/);
    await expect(page.getByRole("heading", { name: "Facturas" })).toBeVisible();

    // USD Invoice from SO1
    await page.getByRole("button", { name: "Nueva factura" }).click();
    const ped1Opt = await page
      .locator("#inv-sales-order option", { hasText: so1Number })
      .getAttribute("value");
    expect(ped1Opt).toBeTruthy();
    if (ped1Opt) await page.locator("#inv-sales-order").selectOption(ped1Opt);
    await page.getByLabel("Moneda del documento").selectOption("USD");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const inv1DraftRow = page.locator("tr", { hasText: so1Number });
    await expect(inv1DraftRow).toContainText("Sin asignar (borrador)");
    await inv1DraftRow.getByRole("button", { name: `Emitir factura ${so1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const inv1Row = page.locator("tr", { hasText: so1Number });
    await expect(inv1Row).toBeVisible();
    const inv1Number = (await inv1Row.locator("td").first().innerText()).trim();
    expect(inv1Number).toMatch(/^\d{8}$/);
    await expect(inv1Row).toContainText("$ 100,00");
    await expect(inv1Row).toContainText("Bs. 4.000,00");

    // VES Invoice from SO2 (5 x $2.00 * 40.00 = Bs. 400,00)
    await page.getByRole("button", { name: "Nueva factura" }).click();
    const ped2Opt = await page
      .locator("#inv-sales-order option", { hasText: so2Number })
      .getAttribute("value");
    expect(ped2Opt).toBeTruthy();
    if (ped2Opt) await page.locator("#inv-sales-order").selectOption(ped2Opt);
    await page.getByLabel("Moneda del documento").selectOption("VES");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const inv2DraftRow = page.locator("tr", { hasText: so2Number });
    await inv2DraftRow.getByRole("button", { name: `Emitir factura ${so2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const inv2Row = page.locator("tr", { hasText: so2Number });
    await expect(inv2Row).toBeVisible();
    const inv2Number = (await inv2Row.locator("td").first().innerText()).trim();
    expect(inv2Number).toMatch(/^\d{8}$/);
    expect(Number(inv2Number)).toBe(Number(inv1Number) + 1);
    await expect(inv2Row).toContainText("Bs. 400,00");

    // 3. Inspect Invoice Detail & Browser Print View for inv1
    await inv1Row.getByRole("link", { name: inv1Number, exact: true }).click();
    await expect(page).toHaveURL(/\/invoices\/.+/);
    await expect(page.getByTestId("non-fiscal-banner")).toContainText("DOCUMENTO NO FISCAL");
    await expect(page.getByTestId("invoice-number-display")).toHaveText(inv1Number);
    await expect(page.getByTestId("invoice-customer-name")).toHaveText(
      "Supermercados El Ávila C.A.",
    );
    await expect(page.getByTestId("invoice-customer-rif")).toHaveText("G-20000110-0");
    await expect(page.getByTestId("invoice-total-display")).toHaveText("$ 100,00");
    await expect(page.getByTestId("invoice-ves-equivalent")).toContainText("Bs. 4.000,00");

    // 4. Verify Kardex outbound movements for M3-HAR-001 (20 in - 10 out - 5 out = 5 on hand @ $1.00)
    await page.getByRole("link", { name: "Kardex" }).click();
    await expect(page).toHaveURL(/\/kardex$/);
    const harKardexOpt = await page
      .locator("#kardex-product-select option", { hasText: "M3-HAR-001" })
      .getAttribute("value");
    if (harKardexOpt) await page.locator("#kardex-product-select").selectOption(harKardexOpt);

    await expect(page.getByTestId("kardex-on-hand")).toContainText("5");
    await expect(page.getByTestId("kardex-average-cost")).toContainText("$ 1,00");
    await expect(page.getByTestId("kardex-total-value")).toContainText("$ 5,00");
    await expect(page.locator("tr", { hasText: inv1Number })).toContainText("Salida");
    await expect(page.locator("tr", { hasText: inv2Number })).toContainText("Salida");

    // 5. Receipts with IGTF 3% on USD + partial VES receipt settling inv1
    await page.getByRole("link", { name: "Cobros y pagos" }).click();
    await expect(page).toHaveURL(/\/billing$/);

    // Partial USD receipt ($ 40,00 -> IGTF $ 1,20 -> Total charged $ 41,20)
    await page.getByRole("button", { name: "Nuevo cobro" }).click();
    const inv1BillingOpt = await page
      .locator("#receipt-invoice option", { hasText: inv1Number })
      .getAttribute("value");
    expect(inv1BillingOpt).toBeTruthy();
    if (inv1BillingOpt) await page.locator("#receipt-invoice").selectOption(inv1BillingOpt);
    await page.getByLabel("Moneda del cobro").selectOption("USD");
    await page.getByLabel("Monto a aplicar").fill("40,00");
    await expect(page.getByTestId("receipt-preview-igtf")).toHaveText("$ 1,20");
    await expect(page.getByTestId("receipt-preview-total")).toHaveText("$ 41,20");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const cob1Row = page.locator("tr", { hasText: inv1Number }).filter({ hasText: "$ 41,20" });
    await expect(cob1Row).toContainText("$ 1,20");
    const cob1Number = (await cob1Row.locator("td").first().innerText()).trim();
    await cob1Row.getByRole("button", { name: `Emitir ${cob1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(cob1Row).toContainText("Emitido");

    // Partial VES receipt (Bs. 2.400,00 at rate 40 = $ 60,00 -> settles remaining balance, ZERO IGTF!)
    await page.getByRole("button", { name: "Nuevo cobro" }).click();
    if (inv1BillingOpt) await page.locator("#receipt-invoice").selectOption(inv1BillingOpt);
    await page.getByLabel("Moneda del cobro").selectOption("VES");
    await page.getByLabel("Monto a aplicar").fill("2.400,00");
    await expect(page.getByTestId("receipt-igtf-preview")).toContainText("sin IGTF");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const cob2Row = page.locator("tr", { hasText: inv1Number }).filter({ hasText: "Bs. 2.400,00" });
    const cob2Number = (await cob2Row.locator("td").first().innerText()).trim();
    await cob2Row.getByRole("button", { name: `Emitir ${cob2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(cob2Row).toContainText("Emitido");
    await expect(cob2Row).toContainText("$ 60,00");

    // 6. Supplier Payment against our Goods Receipt ($ 20,00)
    await page.getByRole("tab", { name: "Pagos (proveedores)" }).click();
    await page.getByRole("button", { name: "Nuevo pago" }).click();
    const grPayOpt = await page
      .locator("#payment-gr option", { hasText: setup.grNumber })
      .getAttribute("value");
    expect(grPayOpt).toBeTruthy();
    if (grPayOpt) await page.locator("#payment-gr").selectOption(grPayOpt);
    await page.getByLabel("Moneda del pago").selectOption("USD");
    await page.getByLabel("Monto a pagar").fill("20,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const pag1Row = page.locator("tr", { hasText: setup.grNumber });
    const pag1Number = (await pag1Row.locator("td").first().innerText()).trim();
    await pag1Row.getByRole("button", { name: `Emitir ${pag1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(pag1Row).toContainText("Emitido");

    // 7. Outstanding Balances: verify Por cobrar (inv1 Saldado, inv2 Pendiente Bs. 400,00) & Por pagar (Saldado)
    await page.getByRole("link", { name: "Saldos pendientes" }).click();
    await expect(page).toHaveURL(/\/balances$/);
    await expect(page.locator("tr", { hasText: inv1Number })).toContainText("Saldado");
    await expect(page.locator("tr", { hasText: inv1Number })).toContainText("$ 0,00");
    await expect(page.locator("tr", { hasText: inv2Number })).toContainText("Pendiente");
    await expect(page.locator("tr", { hasText: inv2Number })).toContainText("Bs. 400,00");

    await page.getByRole("tab", { name: "Por pagar" }).click();
    await expect(page.locator("tr", { hasText: setup.grNumber })).toContainText("Saldado");
    await expect(page.locator("tr", { hasText: setup.grNumber })).toContainText("$ 0,00");
  });
});
