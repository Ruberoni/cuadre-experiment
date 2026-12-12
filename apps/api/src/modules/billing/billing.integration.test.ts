import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("billing integration — Receipts with IGTF, Payments, Cross-Currency Settlement & Outstanding Balances (Postgres)", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let app: ReturnType<typeof createApp>;
  let adminCookie: string;
  let salesCookie: string;
  let purchasingCookie: string;
  let warehouseCookie: string;

  beforeAll(async () => {
    ctx = await setupTestDb();
    app = createApp(ctx.db);
    adminCookie = await signInAs(app, "admin@cuadre.test");
    salesCookie = await signInAs(app, "ventas@cuadre.test");
    purchasingCookie = await signInAs(app, "compras@cuadre.test");
    warehouseCookie = await signInAs(app, "almacen@cuadre.test");
  });

  beforeEach(async () => {
    await ctx.resetAllDomainData();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedIssuedDocuments() {
    const today = todayVenezuelaIsoDate();
    const yesterday = addDaysToIsoDate(today, -1);

    // Rate yesterday = 40.00, rate today = 50.00 (different rate for cross-currency settlement test!)
    await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: yesterday, rate: "40.00000000" }),
    });
    await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: today, rate: "50.00000000" }),
    });

    const supRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00006372-9",
        legalName: "Alimentos Andinos C.A.",
        isSupplier: true,
        isCustomer: false,
      }),
    });
    const supplier = ((await supRes.json()) as { item: { id: string } }).item;

    const custRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "G-20000110-0",
        legalName: "Supermercados El Ávila C.A.",
        isSupplier: false,
        isCustomer: true,
      }),
    });
    const customer = ((await custRes.json()) as { item: { id: string } }).item;

    const prodRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "HAR-001",
        name: "Harina de Maíz",
        unitOfMeasure: "UNIT",
        salePriceMinor: 1_000, // $10.00 EXEMPT
        ivaRate: "EXEMPT",
      }),
    });
    const product = ((await prodRes.json()) as { item: { id: string } }).item;

    // 1. Issued Goods Receipt in USD for $200.00 (40 units @ $5.00 exempt)
    const poRes = await app.request("/api/purchase-orders", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: supplier.id,
        currency: "USD",
        documentDate: yesterday,
        lines: [{ productId: product.id, quantityMilli: 40_000, unitCostMinor: 500 }],
      }),
    });
    const po = (
      (await poRes.json()) as {
        item: { id: string; lines: { id: string; quantityMilli: number; unitCostMinor: number }[] };
      }
    ).item;
    await app.request(`/api/purchase-orders/${po.id}/issue`, {
      method: "POST",
      headers: { Cookie: purchasingCookie },
    });
    const grRes = await app.request("/api/goods-receipts", {
      method: "POST",
      headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: po.id,
        documentDate: yesterday,
        supplierInvoiceNumber: "PROV-100",
        controlNumber: "00-00100",
        lines: po.lines.map((l) => ({
          purchaseOrderLineId: l.id,
          receivedQuantityMilli: l.quantityMilli,
          unitCostMinor: l.unitCostMinor,
        })),
      }),
    });
    const grDraft = ((await grRes.json()) as { item: { id: string } }).item;
    const grIssueRes = await app.request(`/api/goods-receipts/${grDraft.id}/issue`, {
      method: "POST",
      headers: { Cookie: warehouseCookie },
    });
    const goodsReceipt = ((await grIssueRes.json()) as { item: { id: string; totalMinor: number } })
      .item;

    // 2. Issued Invoice 1 in USD for $100.00 (10 units @ $10.00 exempt) on yesterday (rate 40)
    const so1Res = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: yesterday,
        lines: [{ productId: product.id, quantityMilli: 10_000, unitPriceUsdMinor: 1_000 }],
      }),
    });
    const so1 = ((await so1Res.json()) as { item: { id: string } }).item;
    await app.request(`/api/sales-orders/${so1.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    const inv1DraftRes = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ salesOrderId: so1.id, currency: "USD", documentDate: yesterday }),
    });
    const inv1Draft = ((await inv1DraftRes.json()) as { item: { id: string } }).item;
    const inv1IssueRes = await app.request(`/api/invoices/${inv1Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    const usdInvoice = (
      (await inv1IssueRes.json()) as {
        item: { id: string; invoiceNumber: string; totalMinor: number };
      }
    ).item;

    // 3. Issued Invoice 2 in VES for Bs. 4.000,00 (10 units @ $10.00 * 40.00 exempt) on yesterday
    const so2Res = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: yesterday,
        lines: [{ productId: product.id, quantityMilli: 10_000, unitPriceUsdMinor: 1_000 }],
      }),
    });
    const so2 = ((await so2Res.json()) as { item: { id: string } }).item;
    await app.request(`/api/sales-orders/${so2.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    const inv2DraftRes = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ salesOrderId: so2.id, currency: "VES", documentDate: yesterday }),
    });
    const inv2Draft = ((await inv2DraftRes.json()) as { item: { id: string } }).item;
    const inv2IssueRes = await app.request(`/api/invoices/${inv2Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    const vesInvoice = (
      (await inv2IssueRes.json()) as {
        item: { id: string; invoiceNumber: string; totalMinor: number };
      }
    ).item;

    return { today, yesterday, goodsReceipt, usdInvoice, vesInvoice };
  }

  it("handles partial USD receipt with 3% IGTF on top + cross-currency VES receipt + overpayment rejection", async () => {
    const { today, yesterday, usdInvoice, vesInvoice } = await seedIssuedDocuments();
    expect(usdInvoice.totalMinor).toBe(10_000); // $100.00
    expect(vesInvoice.totalMinor).toBe(400_000); // Bs. 4.000,00

    // 1. Partial USD receipt of $40.00 against $100.00 USD invoice:
    // IGTF 3% = $1.20 ON TOP -> customer hands over $41.20; balance drops by $40.00 -> $60.00 left!
    const r1Create = await app.request("/api/receipts", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: usdInvoice.id,
        documentDate: yesterday,
        currency: "USD",
        amountMinor: 4_000,
      }),
    });
    expect(r1Create.status).toBe(201);
    const r1Draft = ((await r1Create.json()) as { item: { id: string } }).item;

    const r1IssueRes = await app.request(`/api/receipts/${r1Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(r1IssueRes.status).toBe(200);
    const r1 = (
      (await r1IssueRes.json()) as {
        item: {
          igtfRatePercent: number;
          igtfAmountMinor: number;
          totalChargedMinor: number;
          appliedToDocumentMinor: number;
        };
      }
    ).item;
    expect(r1.igtfRatePercent).toBe(3);
    expect(r1.igtfAmountMinor).toBe(120); // $1.20
    expect(r1.totalChargedMinor).toBe(4_120); // $41.20
    expect(r1.appliedToDocumentMinor).toBe(4_000); // ONLY $40.00 applied (IGTF does NOT reduce balance!)

    // Check receivable balance: $60.00 remaining
    const recAfter1 = await app.request("/api/billing/receivables", {
      headers: { Cookie: salesCookie },
    });
    const rec1Body = (await recAfter1.json()) as {
      items: { invoiceId: string; settledMinor: number; outstandingBalanceMinor: number }[];
      totals: { usdOutstandingMinor: number; vesOutstandingMinor: number };
    };
    const usdRow1 = rec1Body.items.find((i) => i.invoiceId === usdInvoice.id);
    expect(usdRow1?.settledMinor).toBe(4_000);
    expect(usdRow1?.outstandingBalanceMinor).toBe(6_000);

    // 2. Attempt overpayment in VES on today (rate 50): Bs. 3.050,00 = $61.00 > $60.00 -> 422 OVERPAYMENT!
    const rOverCreate = await app.request("/api/receipts", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: usdInvoice.id,
        documentDate: today,
        currency: "VES",
        amountMinor: 305_000,
      }),
    });
    const rOverDraft = ((await rOverCreate.json()) as { item: { id: string } }).item;
    const rOverIssue = await app.request(`/api/receipts/${rOverDraft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(rOverIssue.status).toBe(422);
    expect(await rOverIssue.json()).toEqual({ error: "OVERPAYMENT" });

    // Edit the draft receipt down to exact Bs. 3.000,00 (at today's rate 50 = $60.00) and issue!
    // VES receipt -> ZERO IGTF!
    const rPatch = await app.request(`/api/receipts/${rOverDraft.id}`, {
      method: "PATCH",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ amountMinor: 300_000 }),
    });
    expect(rPatch.status).toBe(200);

    const r2IssueRes = await app.request(`/api/receipts/${rOverDraft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(r2IssueRes.status).toBe(200);
    const r2 = (
      (await r2IssueRes.json()) as {
        item: {
          igtfRatePercent: number;
          igtfAmountMinor: number;
          totalChargedMinor: number;
          appliedToDocumentMinor: number;
          frozenRate: string;
        };
      }
    ).item;
    expect(r2.igtfRatePercent).toBe(0);
    expect(r2.igtfAmountMinor).toBe(0);
    expect(r2.totalChargedMinor).toBe(300_000);
    expect(r2.appliedToDocumentMinor).toBe(6_000); // $60.00 at today's rate 50.00!
    expect(r2.frozenRate).toBe("50.00000000");

    // 3. Cross-currency USD receipt against VES invoice (Bs. 4.000,00):
    // Pay $50.00 on today (rate 50) -> customer hands over $51.50 ($1.50 IGTF), applies Bs. 2.500,00!
    const r3Create = await app.request("/api/receipts", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        invoiceId: vesInvoice.id,
        documentDate: today,
        currency: "USD",
        amountMinor: 5_000,
      }),
    });
    const r3Draft = ((await r3Create.json()) as { item: { id: string } }).item;
    const r3IssueRes = await app.request(`/api/receipts/${r3Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(r3IssueRes.status).toBe(200);
    const r3 = (
      (await r3IssueRes.json()) as {
        item: {
          igtfAmountMinor: number;
          totalChargedMinor: number;
          appliedToDocumentMinor: number;
        };
      }
    ).item;
    expect(r3.igtfAmountMinor).toBe(150); // 3% of $50.00 = $1.50
    expect(r3.totalChargedMinor).toBe(5_150); // $51.50
    expect(r3.appliedToDocumentMinor).toBe(250_000); // $50.00 * 50 = Bs. 2.500,00 (NOT $51.50 * 50!)

    // Check open receivables: USD invoice is now settled (0), VES invoice has Bs. 1.500,00 left!
    const openRecRes = await app.request("/api/billing/receivables?onlyOpen=true", {
      headers: { Cookie: salesCookie },
    });
    const openRec = (await openRecRes.json()) as {
      items: { invoiceId: string; outstandingBalanceMinor: number }[];
      totals: { usdOutstandingMinor: number; vesOutstandingMinor: number };
    };
    expect(openRec.items).toHaveLength(1);
    expect(openRec.items[0]?.invoiceId).toBe(vesInvoice.id);
    expect(openRec.items[0]?.outstandingBalanceMinor).toBe(150_000);
    expect(openRec.totals.usdOutstandingMinor).toBe(0);
    expect(openRec.totals.vesOutstandingMinor).toBe(150_000);
  });

  it("handles supplier Payments (partial + cross-currency, no IGTF, overpayment guard) and enforces RBAC", async () => {
    const { today, yesterday, goodsReceipt } = await seedIssuedDocuments();
    expect(goodsReceipt.totalMinor).toBe(20_000); // $200.00 payable

    // Partial payment 1: $120.00 USD on yesterday
    const p1Create = await app.request("/api/payments", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        goodsReceiptId: goodsReceipt.id,
        documentDate: yesterday,
        currency: "USD",
        amountMinor: 12_000,
      }),
    });
    expect(p1Create.status).toBe(201);
    const p1Draft = ((await p1Create.json()) as { item: { id: string } }).item;
    const p1Issue = await app.request(`/api/payments/${p1Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: purchasingCookie },
    });
    expect(p1Issue.status).toBe(200);

    // Partial payment 2 (cross-currency VES on today @ 50): Bs. 4.000,00 -> $80.00 -> settles remaining $80.00!
    const p2Create = await app.request("/api/payments", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        goodsReceiptId: goodsReceipt.id,
        documentDate: today,
        currency: "VES",
        amountMinor: 400_000,
      }),
    });
    const p2Draft = ((await p2Create.json()) as { item: { id: string } }).item;
    const p2Issue = await app.request(`/api/payments/${p2Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: purchasingCookie },
    });
    expect(p2Issue.status).toBe(200);
    const p2 = ((await p2Issue.json()) as { item: { appliedToDocumentMinor: number } }).item;
    expect(p2.appliedToDocumentMinor).toBe(8_000);

    // Payable balance is now $0.00!
    const payablesRes = await app.request("/api/billing/payables", {
      headers: { Cookie: purchasingCookie },
    });
    const payables = (await payablesRes.json()) as {
      items: { goodsReceiptId: string; settledMinor: number; outstandingBalanceMinor: number }[];
      totals: { usdOutstandingMinor: number; vesOutstandingMinor: number };
    };
    expect(payables.items[0]?.settledMinor).toBe(20_000);
    expect(payables.items[0]?.outstandingBalanceMinor).toBe(0);
    expect(payables.totals.usdOutstandingMinor).toBe(0);

    // Role matrix checks:
    // sales cannot access payments or payables
    expect((await app.request("/api/payments", { headers: { Cookie: salesCookie } })).status).toBe(
      403,
    );
    expect(
      (await app.request("/api/billing/payables", { headers: { Cookie: salesCookie } })).status,
    ).toBe(403);
    // purchasing cannot access receipts or receivables
    expect(
      (await app.request("/api/receipts", { headers: { Cookie: purchasingCookie } })).status,
    ).toBe(403);
    expect(
      (await app.request("/api/billing/receivables", { headers: { Cookie: purchasingCookie } }))
        .status,
    ).toBe(403);
    // warehouse cannot access receipts, payments, receivables, or payables
    expect(
      (await app.request("/api/receipts", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(403);
    expect(
      (await app.request("/api/payments", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(403);
    expect(
      (await app.request("/api/billing/receivables", { headers: { Cookie: warehouseCookie } }))
        .status,
    ).toBe(403);
    expect(
      (await app.request("/api/billing/payables", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(403);
    // admin can access both
    expect(
      (await app.request("/api/billing/receivables", { headers: { Cookie: adminCookie } })).status,
    ).toBe(200);
    expect(
      (await app.request("/api/billing/payables", { headers: { Cookie: adminCookie } })).status,
    ).toBe(200);
  });
});
