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
  await expect(page).toHaveURL(/\/products$/);
}

async function signOut(page: import("@playwright/test").Page) {
  await page.getByRole("button", { name: "Cerrar sesión" }).click();
  await expect(page).toHaveURL(/\/login$/);
}

test.describe("Milestone 4: Full MVP Acceptance, Edge Cases, RBAC & Print Polish", () => {
  test("verifies seeded demo data and executes complete buy -> stock -> sell -> collect + supplier payment cycle zeroing out balances", async ({
    page,
  }) => {
    await signIn(page, "admin@cuadre.test");

    // 1. Verify realistic seeded demo data is already present across catalog, balances, and kardex
    await expect(page.getByRole("cell", { name: "HAR-001", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "QUE-001", exact: true })).toBeVisible();
    await expect(page.getByRole("cell", { name: "DET-012", exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Saldos pendientes" }).click();
    await expect(page).toHaveURL(/\/balances$/);
    await expect(page.locator("tr", { hasText: "00000001" })).toContainText("Saldado");
    await expect(page.locator("tr", { hasText: "00000002" })).toContainText("Pendiente");
    await expect(page.locator("tr", { hasText: "00000003" })).toContainText("Pendiente");
    await expect(page.getByTestId("balances-usd-total")).not.toHaveText("$ 0,00");
    await expect(page.getByTestId("balances-ves-total")).not.toHaveText("Bs. 0,00");

    // 2. Create two fresh products (16% IVA UNIT & 8% IVA KILOGRAM) to prove exact WAC + mixed IVA + IGTF + zeroing balances
    await page.getByRole("link", { name: "Productos" }).click();
    await page.getByRole("button", { name: "Nuevo producto" }).click();
    await page.getByLabel("Código / SKU").fill("M4-GEN-01");
    await page.getByLabel("Nombre").fill("Cacao Oscuro M4 1 kg");
    await page.getByLabel("Precio de venta (USD)").fill("10,00");
    await page.getByLabel("Alícuota").click();
    await page.getByRole("option", { name: "General (16%)" }).click();
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Nuevo producto" }).click();
    await page.getByLabel("Código / SKU").fill("M4-RED-01");
    await page.getByLabel("Nombre").fill("Miel Artesanal M4");
    await page.getByLabel("Unidad de medida").click();
    await page.getByRole("option", { name: "Kilogramo" }).click();
    await page.getByLabel("Precio de venta (USD)").fill("20,00");
    await page.getByLabel("Alícuota").click();
    await page.getByRole("option", { name: "Reducida (8%)" }).click();
    await page.getByRole("button", { name: "Crear producto" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 3. Create dedicated Supplier & Customer with valid Venezuelan RIFs
    await page.getByRole("link", { name: "Terceros" }).click();
    await page.getByRole("button", { name: "Nuevo tercero" }).click();
    await page.getByLabel("RIF").fill("J-30876543-0");
    await page.getByLabel("Razón social").fill("Productora Orinoco M4 C.A.");
    await page.getByRole("button", { name: "Crear tercero" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Nuevo tercero" }).click();
    await page.getByLabel("RIF").fill("J-40987654-3");
    await page.getByLabel("Razón social").fill("Comercializadora Miranda M4 C.A.");
    // Switch role flags: uncheck Supplier, check Customer
    await page.getByRole("checkbox", { name: "Proveedor" }).uncheck();
    await page.getByRole("checkbox", { name: "Cliente" }).check();
    await page.getByRole("button", { name: "Crear tercero" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 4. BUY: PO #1 (USD) -> 10 x M4-GEN-01 @ $4.00 (16% IVA) + 5,500 kg x M4-RED-01 @ $10.00 (8% IVA)
    // Subtotal = $40.00 + $55.00 = $95.00; IVA 16% = $6.40; IVA 8% = $4.40; Total = $105.80
    await page.getByRole("link", { name: "Órdenes de compra" }).click();
    await page.getByRole("button", { name: "Nueva orden de compra" }).click();
    await page
      .getByLabel("Proveedor")
      .selectOption({ label: "Productora Orinoco M4 C.A. (J-30876543-0)" });
    await page.getByLabel("Moneda del documento").selectOption("USD");
    await page
      .locator("#po-line-product-0")
      .selectOption({ label: "M4-GEN-01 — Cacao Oscuro M4 1 kg (Unidad)" });
    await page.locator("#po-line-qty-0").fill("10");
    await page.locator("#po-line-cost-0").fill("4,00");
    await page.getByRole("button", { name: "Agregar línea" }).click();
    await page
      .locator("#po-line-product-1")
      .selectOption({ label: "M4-RED-01 — Miel Artesanal M4 (Kilogramo)" });
    await page.locator("#po-line-qty-1").fill("5,5");
    await page.locator("#po-line-cost-1").fill("10,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const po1Row = page
      .locator("tr", { hasText: "Productora Orinoco M4 C.A." })
      .filter({ hasText: "$ 105,80" });
    await expect(po1Row).toBeVisible();
    const po1Number = (await po1Row.locator("td").first().innerText()).trim();
    await po1Row.getByRole("button", { name: `Emitir ${po1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // PO #2 (VES): 10 x M4-GEN-01 @ Bs. 240,00 (= $6.00/unit at 40.00 -> blends WAC of M4-GEN-01 to $5.00!)
    await page.getByRole("button", { name: "Nueva orden de compra" }).click();
    await page
      .getByLabel("Proveedor")
      .selectOption({ label: "Productora Orinoco M4 C.A. (J-30876543-0)" });
    await page.getByLabel("Moneda del documento").selectOption("VES");
    await page
      .locator("#po-line-product-0")
      .selectOption({ label: "M4-GEN-01 — Cacao Oscuro M4 1 kg (Unidad)" });
    await page.locator("#po-line-qty-0").fill("10");
    await page.locator("#po-line-cost-0").fill("240,00");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const po2Row = page
      .locator("tr", { hasText: "Productora Orinoco M4 C.A." })
      .filter({ hasText: "VES" });
    await expect(po2Row).toBeVisible();
    const po2Number = (await po2Row.locator("td").first().innerText()).trim();
    await po2Row.getByRole("button", { name: `Emitir ${po2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 5. STOCK: Issue Goods Receipts for PO1 and PO2
    await page.getByRole("link", { name: "Recepciones" }).click();
    await page.getByRole("button", { name: "Nueva recepción" }).click();
    await page
      .getByLabel("Orden de compra")
      .selectOption({ label: `${po1Number} — Productora Orinoco M4 C.A. (USD)` });
    await page.getByLabel("N.º de factura del proveedor").fill("M4-PROV-USD-1");
    await page.getByLabel("N.º de control").fill("00-M4-0001");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const gr1Row = page.locator("tr", { hasText: "M4-PROV-USD-1" });
    const gr1Number = (await gr1Row.locator("td").first().innerText()).trim();
    await gr1Row.getByRole("button", { name: `Emitir ${gr1Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("button", { name: "Nueva recepción" }).click();
    await page
      .getByLabel("Orden de compra")
      .selectOption({ label: `${po2Number} — Productora Orinoco M4 C.A. (VES)` });
    await page.getByLabel("N.º de factura del proveedor").fill("M4-PROV-VES-2");
    await page.getByLabel("N.º de control").fill("00-M4-0002");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const gr2Row = page.locator("tr", { hasText: "M4-PROV-VES-2" });
    const gr2Number = (await gr2Row.locator("td").first().innerText()).trim();
    await gr2Row.getByRole("button", { name: `Emitir ${gr2Number}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Verify Kardex weighted average cost for M4-GEN-01: 20 units @ $5.00 avg = $100.00 (excluding IVA)
    await page.getByRole("link", { name: "Kardex" }).click();
    const genKardexOpt = await page
      .locator("#kardex-product-select option", { hasText: "M4-GEN-01" })
      .getAttribute("value");
    expect(genKardexOpt).toBeTruthy();
    if (genKardexOpt) await page.locator("#kardex-product-select").selectOption(genKardexOpt);
    await expect(page.getByTestId("kardex-on-hand")).toContainText("20");
    await expect(page.getByTestId("kardex-average-cost")).toContainText("$ 5,00");
    await expect(page.getByTestId("kardex-total-value")).toContainText("$ 100,00");

    // 6. SELL: Sales Order (10 x M4-GEN-01 @ $10.00 [16%] + 2,500 kg x M4-RED-01 @ $20.00 [8%])
    // Base 16% = $100.00 -> IVA 16% = $16.00; Base 8% = $50.00 -> IVA 8% = $4.00
    // Subtotal = $150.00; Total IVA = $20.00; Total = $170.00 (VES equiv @ 40 = Bs. 6.800,00)
    await page.getByRole("link", { name: "Pedidos" }).click();
    await page.getByRole("button", { name: "Nuevo pedido" }).click();
    await page
      .getByLabel("Cliente")
      .selectOption({ label: "Comercializadora Miranda M4 C.A. (J-40987654-3)" });
    const genSoOpt = await page
      .locator("#so-line-product-0 option", { hasText: "M4-GEN-01" })
      .getAttribute("value");
    if (genSoOpt) await page.locator("#so-line-product-0").selectOption(genSoOpt);
    await page.locator("#so-line-qty-0").fill("10");

    await page.getByRole("button", { name: "Agregar línea" }).click();
    const redSoOpt = await page
      .locator("#so-line-product-1 option", { hasText: "M4-RED-01" })
      .getAttribute("value");
    if (redSoOpt) await page.locator("#so-line-product-1").selectOption(redSoOpt);
    await page.locator("#so-line-qty-1").fill("2,5");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const soRow = page
      .locator("tr", { hasText: "Comercializadora Miranda M4 C.A." })
      .filter({ hasText: "$ 170,00" });
    await expect(soRow).toBeVisible();
    const soNumber = (await soRow.locator("td").first().innerText()).trim();
    await soRow.getByRole("button", { name: `Emitir ${soNumber}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // Issue USD Invoice
    await page.getByRole("link", { name: "Facturas" }).click();
    await page.getByRole("button", { name: "Nueva factura" }).click();
    const soInvOpt = await page
      .locator("#inv-sales-order option", { hasText: soNumber })
      .getAttribute("value");
    if (soInvOpt) await page.locator("#inv-sales-order").selectOption(soInvOpt);
    await page.getByLabel("Moneda del documento").selectOption("USD");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const invRow = page.locator("tr", { hasText: soNumber });
    await invRow.getByRole("button", { name: `Emitir factura ${soNumber}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const invNumber = (await invRow.locator("td").first().innerText()).trim();
    expect(invNumber).toMatch(/^\d{8}$/);
    await expect(invRow).toContainText("$ 170,00");
    await expect(invRow).toContainText("Bs. 6.800,00");

    // Verify Invoice detail IVA breakdown per rate + outbound Kardex deduction (20 - 10 = 10 @ $5.00 = $50.00)
    await invRow.getByRole("link", { name: invNumber, exact: true }).click();
    await expect(page.getByTestId("invoice-total-display")).toHaveText("$ 170,00");
    await expect(page.getByTestId("invoice-print-sheet")).toContainText("$ 16,00");
    await expect(page.getByTestId("invoice-print-sheet")).toContainText("$ 4,00");
    await expect(page.getByTestId("invoice-ves-equivalent")).toContainText("Bs. 6.800,00");

    await page.getByRole("link", { name: "Kardex" }).click();
    if (genKardexOpt) await page.locator("#kardex-product-select").selectOption(genKardexOpt);
    await expect(page.getByTestId("kardex-on-hand")).toContainText("10");
    await expect(page.getByTestId("kardex-average-cost")).toContainText("$ 5,00");
    await expect(page.getByTestId("kardex-total-value")).toContainText("$ 50,00");
    await expect(page.locator("tr", { hasText: invNumber })).toContainText("Salida");

    // 7. COLLECT (USD with 3% IGTF on top: $170.00 + $5.10 IGTF = $175.10 delivered, zeros out $170.00 balance)
    await page.getByRole("link", { name: "Cobros y pagos" }).click();
    await page.getByRole("button", { name: "Nuevo cobro" }).click();
    const invBillingOpt = await page
      .locator("#receipt-invoice option", { hasText: invNumber })
      .getAttribute("value");
    if (invBillingOpt) await page.locator("#receipt-invoice").selectOption(invBillingOpt);
    await page.getByLabel("Moneda del cobro").selectOption("USD");
    await page.getByLabel("Monto a aplicar").fill("170,00");
    await expect(page.getByTestId("receipt-preview-igtf")).toHaveText("$ 5,10");
    await expect(page.getByTestId("receipt-preview-total")).toHaveText("$ 175,10");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const receiptRow = page.locator("tr", { hasText: invNumber });
    await expect(receiptRow).toContainText("$ 5,10");
    await expect(receiptRow).toContainText("$ 175,10");
    const receiptNumber = (await receiptRow.locator("td").first().innerText()).trim();
    await receiptRow.getByRole("button", { name: `Emitir ${receiptNumber}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 8. PAY SUPPLIER (settle GR1 USD $105.80 in full)
    await page.getByRole("tab", { name: "Pagos (proveedores)" }).click();
    await page.getByRole("button", { name: "Nuevo pago" }).click();
    const grPayOpt = await page
      .locator("#payment-gr option", { hasText: gr1Number })
      .getAttribute("value");
    if (grPayOpt) await page.locator("#payment-gr").selectOption(grPayOpt);
    await page.getByLabel("Moneda del pago").selectOption("USD");
    await page.getByLabel("Monto a pagar").fill("105,80");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const paymentRow = page.locator("tr", { hasText: gr1Number });
    const paymentNumber = (await paymentRow.locator("td").first().innerText()).trim();
    await paymentRow.getByRole("button", { name: `Emitir ${paymentNumber}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    // 9. Verify zeroed balances in Outstanding Balances (Por cobrar & Por pagar)
    await page.getByRole("link", { name: "Saldos pendientes" }).click();
    await expect(page.locator("tr", { hasText: invNumber })).toContainText("Saldado");
    await expect(page.locator("tr", { hasText: invNumber })).toContainText("$ 0,00");

    await page.getByRole("tab", { name: "Por pagar" }).click();
    await expect(page.locator("tr", { hasText: gr1Number })).toContainText("Saldado");
    await expect(page.locator("tr", { hasText: gr1Number })).toContainText("$ 0,00");
  });

  test("enforces critical edge cases: MISSING_EXCHANGE_RATE, INSUFFICIENT_STOCK, and immutable customer snapshot on issued invoice", async ({
    page,
  }) => {
    await signIn(page, "admin@cuadre.test");

    // --- Edge Case A: MISSING_EXCHANGE_RATE ---
    // Date 30 days in the past precedes the earliest seeded BCV rate (today - 10)
    const oldDateWithoutRate = addDaysToIsoDate(todayVenezuelaIsoDate(), -30);
    await page.getByRole("link", { name: "Órdenes de compra" }).click();
    await page.getByRole("button", { name: "Nueva orden de compra" }).click();
    await page
      .getByLabel("Proveedor")
      .selectOption({ label: "Alimentos Andinos C.A. (J-00006372-9)" });
    await page.getByLabel("Fecha").fill(oldDateWithoutRate);
    await page
      .locator("#po-line-product-0")
      .selectOption({ label: "HAR-001 — Harina de Maíz Precocida 1 kg (Unidad)" });
    await page.locator("#po-line-qty-0").fill("2");
    await page.locator("#po-line-cost-0").fill("1,00");
    await page.getByLabel("Notas (opcional)").fill("Prueba tasa faltante M4");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const missingRatePoRow = page
      .locator("tr", { hasText: "Alimentos Andinos C.A." })
      .filter({ hasText: "$ 2,00" })
      .first();
    const missingRatePoNum = (await missingRatePoRow.locator("td").first().innerText()).trim();
    await missingRatePoRow.getByRole("button", { name: `Emitir ${missingRatePoNum}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();

    await expect(page.getByRole("alert")).toContainText(
      "No existe una tasa BCV registrada en o antes de la fecha del documento.",
    );
    await expect(missingRatePoRow).toContainText("Borrador");
    // Clean up draft PO
    await missingRatePoRow.getByRole("button", { name: `Eliminar ${missingRatePoNum}` }).click();

    // --- Edge Case B: INSUFFICIENT_STOCK ---
    // Request 9999 units of HAR-001 (far exceeding stock on hand)
    await page.getByRole("link", { name: "Pedidos" }).click();
    await page.getByRole("button", { name: "Nuevo pedido" }).click();
    await page
      .getByLabel("Cliente")
      .selectOption({ label: "Supermercados El Ávila C.A. (G-20000110-0)" });
    const harSoOpt = await page
      .locator("#so-line-product-0 option", { hasText: "HAR-001 — Harina de Maíz" })
      .getAttribute("value");
    if (harSoOpt) await page.locator("#so-line-product-0").selectOption(harSoOpt);
    await page.locator("#so-line-qty-0").fill("9999");
    await page.locator("#so-line-price-0").fill("1,45");
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const overStockSoRow = page.locator("tr", { hasText: "$ 14.498,55" }).first();
    const overStockSoNum = (await overStockSoRow.locator("td").first().innerText()).trim();
    await overStockSoRow.getByRole("button", { name: `Emitir ${overStockSoNum}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    await page.getByRole("link", { name: "Facturas" }).click();
    await page.getByRole("button", { name: "Nueva factura" }).click();
    const overStockOpt = await page
      .locator("#inv-sales-order option", { hasText: overStockSoNum })
      .getAttribute("value");
    if (overStockOpt) await page.locator("#inv-sales-order").selectOption(overStockOpt);
    await page.getByRole("button", { name: "Guardar borrador" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const overStockInvRow = page.locator("tr", { hasText: overStockSoNum });
    await overStockInvRow.getByRole("button", { name: `Emitir factura ${overStockSoNum}` }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Emitir" }).click();

    await expect(page.getByRole("alert")).toContainText(
      "No hay existencia suficiente para completar el movimiento.",
    );
    await expect(overStockInvRow).toContainText("Sin asignar (borrador)");
    await expect(overStockInvRow).toContainText("Borrador");
    // Delete the un-issuable draft invoice
    await overStockInvRow
      .getByRole("button", { name: `Eliminar factura ${overStockSoNum}` })
      .click();

    // --- Edge Case C: Editing a customer after invoice issue never alters the issued invoice ---
    // Seeded Invoice 00000001 belongs to Supermercados El Ávila C.A. (G-20000110-0)
    await page
      .locator("tr", { hasText: "00000001" })
      .getByRole("link", { name: "00000001", exact: true })
      .click();
    const invoice1Url = page.url();
    await expect(page.getByTestId("invoice-customer-name")).toHaveText(
      "Supermercados El Ávila C.A.",
    );
    await expect(page.getByTestId("invoice-customer-rif")).toHaveText("G-20000110-0");

    // Edit customer legal name in Partners
    await page.getByRole("link", { name: "Terceros" }).click();
    await page.getByRole("button", { name: "Editar G-20000110-0" }).click();
    await page.getByLabel("Razón social").fill("Supermercados El Ávila Renovado C.A.");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator("tr", { hasText: "G-20000110-0" })).toContainText(
      "Supermercados El Ávila Renovado C.A.",
    );

    // Return to issued Invoice 00000001 -> must still show original legal name snapshot!
    await page.goto(invoice1Url);
    await expect(page.getByTestId("invoice-customer-name")).toHaveText(
      "Supermercados El Ávila C.A.",
    );
    await expect(page.getByTestId("invoice-customer-rif")).toHaveText("G-20000110-0");

    // Restore original legal name to keep DB tidy
    await page.getByRole("link", { name: "Terceros" }).click();
    await page.getByRole("button", { name: "Editar G-20000110-0" }).click();
    await page.getByLabel("Razón social").fill("Supermercados El Ávila C.A.");
    await page.getByRole("button", { name: "Guardar cambios" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });

  test("enforces role-based access control across admin, sales, purchasing, and warehouse (UI + Route Guard + API 403)", async ({
    page,
  }) => {
    // 1. SALES role
    await signIn(page, "ventas@cuadre.test");
    await expect(page.getByRole("link", { name: "Pedidos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Facturas" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Órdenes de compra" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Recepciones" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Kardex" })).toHaveCount(0);

    // Route guard blocks direct URL access to forbidden screens
    await page.goto("/purchase-orders");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await page.goto("/kardex");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();

    // Billing & Balances show only customer tabs for sales
    await page.goto("/billing");
    await expect(page.getByRole("tab", { name: "Cobros (clientes)" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Pagos (proveedores)" })).toHaveCount(0);
    await page.goto("/balances");
    await expect(page.getByRole("tab", { name: "Por cobrar" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Por pagar" })).toHaveCount(0);

    // API enforces 403 on purchasing/kardex/payments endpoints
    const salesStatuses = await page.evaluate(async () => {
      const checks = await Promise.all([
        fetch("/api/purchase-orders", { credentials: "include" }).then((r) => r.status),
        fetch("/api/goods-receipts", { credentials: "include" }).then((r) => r.status),
        fetch("/api/payments", { credentials: "include" }).then((r) => r.status),
        fetch("/api/exchange-rates", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ effectiveDate: "2026-12-12", rate: "40.00000000" }),
        }).then((r) => r.status),
      ]);
      return checks;
    });
    expect(salesStatuses).toEqual([403, 403, 403, 403]);
    await signOut(page);

    // 2. PURCHASING role
    await signIn(page, "compras@cuadre.test");
    await expect(page.getByRole("link", { name: "Órdenes de compra" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Recepciones" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Kardex" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedidos" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Facturas" })).toHaveCount(0);

    // Goods receipts is read-only for purchasing (no "Nueva recepción" button)
    await page.getByRole("link", { name: "Recepciones" }).click();
    await expect(page.getByRole("heading", { name: "Recepciones de mercancía" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Nueva recepción" })).toHaveCount(0);

    // Route guard blocks /sales-orders and /invoices
    await page.goto("/sales-orders");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();
    await page.goto("/invoices");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();

    // Billing & Balances show only supplier tabs for purchasing
    await page.goto("/billing");
    await expect(page.getByRole("tab", { name: "Pagos (proveedores)" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Cobros (clientes)" })).toHaveCount(0);
    await page.goto("/balances");
    await expect(page.getByRole("tab", { name: "Por pagar" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "Por cobrar" })).toHaveCount(0);

    const purchasingStatuses = await page.evaluate(async () => {
      return Promise.all([
        fetch("/api/sales-orders", { credentials: "include" }).then((r) => r.status),
        fetch("/api/invoices", { credentials: "include" }).then((r) => r.status),
        fetch("/api/receipts", { credentials: "include" }).then((r) => r.status),
        fetch("/api/goods-receipts", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }).then((r) => r.status),
      ]);
    });
    expect(purchasingStatuses).toEqual([403, 403, 403, 403]);
    await signOut(page);

    // 3. WAREHOUSE role
    await signIn(page, "almacen@cuadre.test");
    await expect(page.getByRole("link", { name: "Órdenes de compra" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Recepciones" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Kardex" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Pedidos" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Terceros" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Facturas" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Cobros y pagos" })).toHaveCount(0);
    await expect(page.getByRole("link", { name: "Saldos pendientes" })).toHaveCount(0);

    // Warehouse has write access to Goods Receipts, read-only on POs and SOs
    await page.getByRole("link", { name: "Recepciones" }).click();
    await expect(page.getByRole("button", { name: "Nueva recepción" })).toBeVisible();
    await page.getByRole("link", { name: "Órdenes de compra" }).click();
    await expect(page.getByRole("button", { name: "Nueva orden de compra" })).toHaveCount(0);
    await page.getByRole("link", { name: "Pedidos" }).click();
    await expect(page.getByRole("button", { name: "Nuevo pedido" })).toHaveCount(0);

    await page.goto("/invoices");
    await expect(page.getByRole("heading", { name: "Acceso restringido" })).toBeVisible();

    const warehouseStatuses = await page.evaluate(async () => {
      return Promise.all([
        fetch("/api/partners", { credentials: "include" }).then((r) => r.status),
        fetch("/api/invoices", { credentials: "include" }).then((r) => r.status),
        fetch("/api/receipts", { credentials: "include" }).then((r) => r.status),
        fetch("/api/payments", { credentials: "include" }).then((r) => r.status),
        fetch("/api/purchase-orders", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }).then((r) => r.status),
        fetch("/api/sales-orders", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({}),
        }).then((r) => r.status),
      ]);
    });
    expect(warehouseStatuses).toEqual([403, 403, 403, 403, 403, 403]);
    await signOut(page);
  });

  test("verifies Invoice print styles and audits desktop layout, density, and accessibility across all 12 screens", async ({
    page,
  }) => {
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // Screen 1: Login
    await page.goto("/login");
    await expect(page.getByRole("heading", { name: "Iniciar sesión" })).toBeVisible();
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    ).toBe(true);

    // Sign in as admin to audit all authenticated screens (Screens 2-12)
    await signIn(page, "admin@cuadre.test");

    // Record console errors across all authenticated screens + print audit
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(msg.text());
    });

    const routes: readonly { readonly path: string; readonly heading: string }[] = [
      { path: "/products", heading: "Productos" },
      { path: "/exchange-rates", heading: "Tasas BCV" },
      { path: "/partners", heading: "Terceros" },
      { path: "/purchase-orders", heading: "Órdenes de compra" },
      { path: "/goods-receipts", heading: "Recepciones de mercancía" },
      { path: "/kardex", heading: "Kardex" },
      { path: "/sales-orders", heading: "Pedidos" },
      { path: "/invoices", heading: "Facturas" },
      { path: "/billing", heading: "Cobros y pagos" },
      { path: "/balances", heading: "Saldos pendientes" },
    ];

    for (const route of routes) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { level: 1, name: route.heading })).toBeVisible();

      // Verify desktop >= 1280px has no horizontal page OR table container overflow & active nav item has aria-current="page"
      const metrics = await page.evaluate(() => {
        const overflow = document.documentElement.scrollWidth > window.innerWidth;
        const tableOverflow = [...document.querySelectorAll("div.overflow-x-auto")].some(
          (el) => el.scrollWidth > el.clientWidth + 1,
        );
        const h1Count = document.querySelectorAll("h1").length;
        const activeNav = document.querySelector('aside a[aria-current="page"]');
        const smallButtons = [...document.querySelectorAll("button, aside a")].filter((el) => {
          const rect = el.getBoundingClientRect();
          if (rect.width === 0 || rect.height === 0) return false;
          return rect.width < 24 || rect.height < 24;
        });
        return {
          overflow,
          tableOverflow,
          h1Count,
          hasActiveNav: Boolean(activeNav),
          smallControlCount: smallButtons.length,
        };
      });

      expect(metrics.overflow, `Horizontal overflow on ${route.path}`).toBe(false);
      expect(metrics.tableOverflow, `Table container overflow on ${route.path}`).toBe(false);
      expect(metrics.h1Count, `Single h1 heading on ${route.path}`).toBe(1);
      expect(metrics.hasActiveNav, `Active nav aria-current on ${route.path}`).toBe(true);
      expect(
        metrics.smallControlCount,
        `WCAG 2.2 SC 2.5.8 pointer target >=24x24px on ${route.path}`,
      ).toBe(0);
    }

    // Screen 12: Invoice Detail + Print Media Audit (seeded USD invoice 00000001)
    await page.goto("/invoices");
    await page
      .locator("tr", { hasText: "00000001" })
      .getByRole("link", { name: "00000001", exact: true })
      .click();
    await expect(page.getByTestId("invoice-print-sheet")).toBeVisible();
    await expect(page.getByRole("complementary", { name: "Navegación principal" })).toBeVisible();

    // Emulate browser print media and verify navigation chrome is cleanly hidden while fiscal sheet displays all required blocks
    await page.emulateMedia({ media: "print" });
    await expect(page.getByRole("complementary", { name: "Navegación principal" })).toBeHidden();
    await expect(page.getByRole("button", { name: "Imprimir" })).toBeHidden();
    await expect(page.getByTestId("invoice-outstanding-balance")).toBeHidden();

    const sheet = page.getByTestId("invoice-print-sheet");
    await expect(sheet).toBeVisible();
    await expect(page.getByTestId("non-fiscal-banner")).toBeVisible();
    await expect(page.getByTestId("non-fiscal-banner")).toContainText("DOCUMENTO NO FISCAL");
    await expect(sheet).toContainText("Distribuidora Cuadre C.A.");
    await expect(sheet).toContainText("J-40123456-9");
    await expect(sheet).toContainText("Contribuyente especial");
    await expect(page.getByTestId("invoice-customer-name")).toHaveText(
      "Supermercados El Ávila C.A.",
    );
    await expect(page.getByTestId("invoice-customer-rif")).toHaveText("G-20000110-0");
    await expect(page.getByTestId("invoice-ves-equivalent")).toBeVisible();
    await expect(page.getByTestId("invoice-ves-equivalent")).toContainText("Bs.");

    await page.emulateMedia({ media: "screen" });
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
  });
});
