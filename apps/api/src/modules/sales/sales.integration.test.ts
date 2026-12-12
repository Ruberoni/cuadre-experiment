import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("sales + outbound inventory integration (Postgres)", () => {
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

  async function seedInventoryAndMasterData() {
    const today = todayVenezuelaIsoDate();
    const yesterday = addDaysToIsoDate(today, -1);

    await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: yesterday, rate: "40.00000000" }),
    });
    await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: today, rate: "36.12345678" }),
    });

    const supRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00006372-9",
        legalName: "Proveedor Mayorista C.A.",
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
        address: "Av. Francisco de Miranda, Caracas",
      }),
    });
    const customer = ((await custRes.json()) as { item: { id: string } }).item;

    const pCafRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "CAF-001",
        name: "Café Molido 500 g",
        unitOfMeasure: "UNIT",
        salePriceMinor: 1_000, // $10.00
        ivaRate: "GENERAL",
      }),
    });
    const prodCaf = ((await pCafRes.json()) as { item: { id: string } }).item;

    const pAzuRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "AZU-020",
        name: "Azúcar Refinada",
        unitOfMeasure: "KILOGRAM",
        salePriceMinor: 200, // $2.00
        ivaRate: "REDUCED",
      }),
    });
    const prodAzu = ((await pAzuRes.json()) as { item: { id: string } }).item;

    const pHarRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "HAR-001",
        name: "Harina de Maíz",
        unitOfMeasure: "UNIT",
        salePriceMinor: 150, // $1.50
        ivaRate: "EXEMPT",
      }),
    });
    const prodHar = ((await pHarRes.json()) as { item: { id: string } }).item;

    // Inbound stock via PO + Goods Receipt:
    // CAF-001: 10 units @ $5.00 + 10 units @ $7.00 -> 20 units @ $6.00 avg ($120.00)
    // AZU-020: 10 kg @ $1.00 -> 10 kg @ $1.00 avg ($10.00)
    // HAR-001: 5 units @ $1.00 -> 5 units @ $1.00 avg ($5.00)
    async function receiveStock(
      lines: { productId: string; quantityMilli: number; unitCostMinor: number }[],
      invNo: string,
    ) {
      const poRes = await app.request("/api/purchase-orders", {
        method: "POST",
        headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: supplier.id,
          currency: "USD",
          documentDate: yesterday,
          lines,
        }),
      });
      const po = (
        (await poRes.json()) as {
          item: {
            id: string;
            lines: { id: string; quantityMilli: number; unitCostMinor: number }[];
          };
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
          supplierInvoiceNumber: invNo,
          controlNumber: `00-${invNo}`,
          lines: po.lines.map((l) => ({
            purchaseOrderLineId: l.id,
            receivedQuantityMilli: l.quantityMilli,
            unitCostMinor: l.unitCostMinor,
          })),
        }),
      });
      const gr = ((await grRes.json()) as { item: { id: string } }).item;
      await app.request(`/api/goods-receipts/${gr.id}/issue`, {
        method: "POST",
        headers: { Cookie: warehouseCookie },
      });
    }

    await receiveStock(
      [
        { productId: prodCaf.id, quantityMilli: 10_000, unitCostMinor: 500 },
        { productId: prodAzu.id, quantityMilli: 10_000, unitCostMinor: 100 },
        { productId: prodHar.id, quantityMilli: 5_000, unitCostMinor: 100 },
      ],
      "SUP-001",
    );
    await receiveStock(
      [{ productId: prodCaf.id, quantityMilli: 10_000, unitCostMinor: 700 }],
      "SUP-002",
    );

    return { today, yesterday, supplier, customer, prodCaf, prodAzu, prodHar };
  }

  it("issues USD and VES invoices, snapshots customer at issue time, posts outbound Kardex, and preserves gapless numbering across deleted drafts", async () => {
    const { today, yesterday, customer, prodCaf, prodAzu, prodHar } =
      await seedInventoryAndMasterData();

    // 1. Create Draft Sales Order 1 (default price for CAF, custom price for AZU, default for HAR)
    const so1Res = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: yesterday,
        lines: [
          { productId: prodCaf.id, quantityMilli: 5_000 }, // default $10.00 -> $50.00 (16% IVA)
          { productId: prodAzu.id, quantityMilli: 2_500, unitPriceUsdMinor: 400 }, // override $4.00 -> $10.00 (8% IVA)
          { productId: prodHar.id, quantityMilli: 5_000 }, // default $1.50 -> $7.50 (EXEMPT) — empties HAR stock!
        ],
      }),
    });
    expect(so1Res.status).toBe(201);
    const so1 = (
      (await so1Res.json()) as {
        item: {
          id: string;
          status: string;
          subtotalUsdMinor: number;
          ivaTotalUsdMinor: number;
          totalUsdMinor: number;
        };
      }
    ).item;
    expect(so1.status).toBe("DRAFT");
    expect(so1.subtotalUsdMinor).toBe(6_750); // $50 + $10 + $7.50 = $67.50
    expect(so1.ivaTotalUsdMinor).toBe(880); // $8.00 + $0.80 = $8.80
    expect(so1.totalUsdMinor).toBe(7_630); // $76.30

    // Issue Sales Order 1
    const issueSo1 = await app.request(`/api/sales-orders/${so1.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(issueSo1.status).toBe(200);

    // 2. Create Draft Invoice A (USD) — consumes NO number while Draft!
    const invARes = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: so1.id,
        currency: "USD",
        documentDate: yesterday,
      }),
    });
    expect(invARes.status).toBe(201);
    const invADraft = (
      (await invARes.json()) as { item: { id: string; invoiceNumber: string | null } }
    ).item;
    expect(invADraft.invoiceNumber).toBeNull();

    // 1:1 enforcement: second invoice for same SO must fail 409
    const dupInvRes = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: so1.id,
        currency: "VES",
        documentDate: yesterday,
      }),
    });
    expect(dupInvRes.status).toBe(409);

    // Delete Draft Invoice A -> allows creating a new draft and consumes NO number
    const delDraftRes = await app.request(`/api/invoices/${invADraft.id}`, {
      method: "DELETE",
      headers: { Cookie: salesCookie },
    });
    expect(delDraftRes.status).toBe(200);

    // Recreate and issue Invoice 1 in USD (rate yesterday = 40.00000000)
    const inv1Create = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: so1.id,
        currency: "USD",
        documentDate: yesterday,
      }),
    });
    const inv1Draft = ((await inv1Create.json()) as { item: { id: string } }).item;

    const inv1IssueRes = await app.request(`/api/invoices/${inv1Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(inv1IssueRes.status).toBe(200);
    const inv1 = (
      (await inv1IssueRes.json()) as {
        item: {
          id: string;
          invoiceNumber: string;
          status: string;
          frozenRate: string;
          totalMinor: number;
          vesEquivalentTotalMinor: number;
          outstandingBalanceMinor: number;
          customerLegalName: string;
          customerRif: string;
          companyLegalName: string;
          companyRif: string;
        };
      }
    ).item;

    expect(inv1.status).toBe("ISSUED");
    expect(inv1.invoiceNumber).toBe("00000001"); // First number, zero gaps!
    expect(inv1.frozenRate).toBe("40.00000000");
    expect(inv1.totalMinor).toBe(7_630);
    expect(inv1.vesEquivalentTotalMinor).toBe(305_200); // $76.30 * 40 = Bs. 3.052,00
    expect(inv1.outstandingBalanceMinor).toBe(7_630);
    expect(inv1.customerLegalName).toBe("Supermercados El Ávila C.A.");
    expect(inv1.customerRif).toBe("G-20000110-0");
    expect(inv1.companyLegalName).toBe("Distribuidora Cuadre C.A.");
    expect(inv1.companyRif).toBe("J-40123456-9");

    // 3. Edit customer legal name & RIF AFTER issuing Invoice 1 -> issued invoice snapshot MUST NOT change!
    const editPartnerRes = await app.request(`/api/partners/${customer.id}`, {
      method: "PATCH",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        legalName: "Supermercados El Ávila RENOMBRADO C.A.",
        rif: "J-30123456-1",
      }),
    });
    expect(editPartnerRes.status).toBe(200);

    const refetchInv1 = await app.request(`/api/invoices/${inv1.id}`, {
      headers: { Cookie: salesCookie },
    });
    const refetched = (
      (await refetchInv1.json()) as { item: { customerLegalName: string; customerRif: string } }
    ).item;
    expect(refetched.customerLegalName).toBe("Supermercados El Ávila C.A.");
    expect(refetched.customerRif).toBe("G-20000110-0");

    // 4. Verify outbound Kardex movements:
    // CAF-001: had 20 @ $6.00 ($120.00), sold 5 -> 15 left @ $6.00 ($90.00), outbound cost = $30.00
    const cafKardexRes = await app.request(`/api/inventory/kardex/${prodCaf.id}`, {
      headers: { Cookie: adminCookie },
    });
    const cafKardex = (await cafKardexRes.json()) as {
      balance: { onHandMilli: number; totalValueUsdMinor: number; averageCostUsdMinor: number };
      movements: {
        direction: string;
        sourceType: string;
        sourceReference: string;
        totalCostUsdMinor: number;
      }[];
    };
    expect(cafKardex.balance.onHandMilli).toBe(15_000);
    expect(cafKardex.balance.totalValueUsdMinor).toBe(9_000);
    expect(cafKardex.balance.averageCostUsdMinor).toBe(600);
    const outMove = cafKardex.movements.find((m) => m.direction === "OUTBOUND");
    expect(outMove?.sourceType).toBe("INVOICE");
    expect(outMove?.sourceReference).toBe("00000001");
    expect(outMove?.totalCostUsdMinor).toBe(3_000);

    // HAR-001: emptied completely (5 sold of 5 on hand) -> 0 on hand, 0 value, 0 avg cost!
    const harKardexRes = await app.request(`/api/inventory/kardex/${prodHar.id}`, {
      headers: { Cookie: adminCookie },
    });
    const harKardex = (await harKardexRes.json()) as {
      balance: { onHandMilli: number; totalValueUsdMinor: number; averageCostUsdMinor: number };
    };
    expect(harKardex.balance.onHandMilli).toBe(0);
    expect(harKardex.balance.totalValueUsdMinor).toBe(0);
    expect(harKardex.balance.averageCostUsdMinor).toBe(0);

    // 5. Create & Issue Sales Order 2 + VES Invoice (today's rate 36.12345678, unitPrice $1.01 x 10)
    const so2Res = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: today,
        lines: [{ productId: prodCaf.id, quantityMilli: 10_000, unitPriceUsdMinor: 101 }],
      }),
    });
    const so2 = ((await so2Res.json()) as { item: { id: string } }).item;
    await app.request(`/api/sales-orders/${so2.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });

    const inv2Create = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: so2.id,
        currency: "VES",
        documentDate: today,
      }),
    });
    const inv2Draft = ((await inv2Create.json()) as { item: { id: string } }).item;
    const inv2Issue = await app.request(`/api/invoices/${inv2Draft.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(inv2Issue.status).toBe(200);
    const inv2 = (
      (await inv2Issue.json()) as {
        item: {
          invoiceNumber: string;
          currency: string;
          subtotalMinor: number;
          ivaTotalMinor: number;
          totalMinor: number;
          vesEquivalentTotalMinor: number | null;
          customerLegalName: string;
          lines: { unitPriceMinor: number; lineSubtotalMinor: number }[];
        };
      }
    ).item;
    expect(inv2.invoiceNumber).toBe("00000002");
    expect(inv2.currency).toBe("VES");
    // $1.01 * 36.12345678 = 3648 minor (Bs. 36,48) -> * 10 = 36480 (Bs. 364,80)
    expect(inv2.lines[0]?.unitPriceMinor).toBe(3_648);
    expect(inv2.lines[0]?.lineSubtotalMinor).toBe(36_480);
    expect(inv2.subtotalMinor).toBe(36_480);
    expect(inv2.ivaTotalMinor).toBe(5_837);
    expect(inv2.totalMinor).toBe(42_317);
    expect(inv2.vesEquivalentTotalMinor).toBeNull();
    // Snapshotted NEW customer name at issue time of Invoice 2!
    expect(inv2.customerLegalName).toBe("Supermercados El Ávila RENOMBRADO C.A.");
  });

  it("rolls back atomically on INSUFFICIENT_STOCK without deducting earlier lines or leaving an invoice number gap", async () => {
    const { yesterday, customer, prodCaf, prodHar } = await seedInventoryAndMasterData();

    // Line 1: CAF-001 qty 2 (in stock: 20)
    // Line 2: HAR-001 qty 99 (in stock: 5 -> INSUFFICIENT_STOCK!)
    const soFailRes = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: yesterday,
        lines: [
          { productId: prodCaf.id, quantityMilli: 2_000 },
          { productId: prodHar.id, quantityMilli: 99_000 },
        ],
      }),
    });
    const soFail = ((await soFailRes.json()) as { item: { id: string } }).item;
    await app.request(`/api/sales-orders/${soFail.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });

    const invFailCreate = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: soFail.id,
        currency: "USD",
        documentDate: yesterday,
      }),
    });
    const invFail = ((await invFailCreate.json()) as { item: { id: string } }).item;

    const failIssueRes = await app.request(`/api/invoices/${invFail.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(failIssueRes.status).toBe(422);
    expect(await failIssueRes.json()).toEqual({ error: "INSUFFICIENT_STOCK" });

    // Verify rollback: CAF-001 still has full 20 units (Line 1 was rolled back!)
    const cafKardexRes = await app.request(`/api/inventory/kardex/${prodCaf.id}`, {
      headers: { Cookie: adminCookie },
    });
    const cafKardex = (await cafKardexRes.json()) as {
      balance: { onHandMilli: number };
      movements: { direction: string }[];
    };
    expect(cafKardex.balance.onHandMilli).toBe(20_000);
    expect(cafKardex.movements.filter((m) => m.direction === "OUTBOUND")).toHaveLength(0);

    // Verify invoice is still DRAFT with null invoiceNumber
    const checkFailInv = await app.request(`/api/invoices/${invFail.id}`, {
      headers: { Cookie: salesCookie },
    });
    const stillDraft = (
      (await checkFailInv.json()) as { item: { status: string; invoiceNumber: string | null } }
    ).item;
    expect(stillDraft.status).toBe("DRAFT");
    expect(stillDraft.invoiceNumber).toBeNull();

    // Now issue a valid invoice -> MUST get "00000001" (zero gap from the rolled-back attempt!)
    const soOkRes = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: customer.id,
        documentDate: yesterday,
        lines: [{ productId: prodCaf.id, quantityMilli: 1_000 }],
      }),
    });
    const soOk = ((await soOkRes.json()) as { item: { id: string } }).item;
    await app.request(`/api/sales-orders/${soOk.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    const invOkCreate = await app.request("/api/invoices", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        salesOrderId: soOk.id,
        currency: "USD",
        documentDate: yesterday,
      }),
    });
    const invOk = ((await invOkCreate.json()) as { item: { id: string } }).item;
    const okIssueRes = await app.request(`/api/invoices/${invOk.id}/issue`, {
      method: "POST",
      headers: { Cookie: salesCookie },
    });
    expect(okIssueRes.status).toBe(200);
    const issuedOk = ((await okIssueRes.json()) as { item: { invoiceNumber: string } }).item;
    expect(issuedOk.invoiceNumber).toBe("00000001");
  });

  it("assigns strictly gapless sequential 8-digit invoice numbers under concurrent issuance", async () => {
    const { yesterday, customer, prodCaf } = await seedInventoryAndMasterData();

    const draftInvoiceIds: string[] = [];
    for (let i = 0; i < 5; i++) {
      const soRes = await app.request("/api/sales-orders", {
        method: "POST",
        headers: { Cookie: salesCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          customerId: customer.id,
          documentDate: yesterday,
          lines: [{ productId: prodCaf.id, quantityMilli: 2_000 }],
        }),
      });
      const so = ((await soRes.json()) as { item: { id: string } }).item;
      await app.request(`/api/sales-orders/${so.id}/issue`, {
        method: "POST",
        headers: { Cookie: salesCookie },
      });
      const invRes = await app.request("/api/invoices", {
        method: "POST",
        headers: { Cookie: salesCookie, "Content-Type": "application/json" },
        body: JSON.stringify({
          salesOrderId: so.id,
          currency: "USD",
          documentDate: yesterday,
        }),
      });
      const inv = ((await invRes.json()) as { item: { id: string } }).item;
      draftInvoiceIds.push(inv.id);
    }

    // Issue all 5 concurrently!
    const responses = await Promise.all(
      draftInvoiceIds.map((id) =>
        app.request(`/api/invoices/${id}/issue`, {
          method: "POST",
          headers: { Cookie: salesCookie },
        }),
      ),
    );

    const numbers: string[] = [];
    for (const res of responses) {
      expect(res.status).toBe(200);
      const body = (await res.json()) as { item: { invoiceNumber: string } };
      numbers.push(body.item.invoiceNumber);
    }

    numbers.sort();
    expect(numbers).toEqual(["00000001", "00000002", "00000003", "00000004", "00000005"]);

    // Stock deducted accurately: 20 - (5 * 2) = 10 units left
    const cafKardexRes = await app.request(`/api/inventory/kardex/${prodCaf.id}`, {
      headers: { Cookie: adminCookie },
    });
    const cafKardex = (await cafKardexRes.json()) as { balance: { onHandMilli: number } };
    expect(cafKardex.balance.onHandMilli).toBe(10_000);
  });

  it("enforces role matrix for sales orders and invoices (admin/sales write, warehouse reads SO only, purchasing denied)", async () => {
    const { yesterday, supplier, customer, prodCaf } = await seedInventoryAndMasterData();

    // Non-customer partner rejected with 422 PARTNER_NOT_CUSTOMER
    const notCustomerRes = await app.request("/api/sales-orders", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        customerId: supplier.id,
        documentDate: yesterday,
        lines: [{ productId: prodCaf.id, quantityMilli: 1_000 }],
      }),
    });
    expect(notCustomerRes.status).toBe(422);
    expect(await notCustomerRes.json()).toEqual({ error: "PARTNER_NOT_CUSTOMER" });

    // Purchasing cannot read or write sales orders or invoices
    expect(
      (await app.request("/api/sales-orders", { headers: { Cookie: purchasingCookie } })).status,
    ).toBe(403);
    expect(
      (await app.request("/api/invoices", { headers: { Cookie: purchasingCookie } })).status,
    ).toBe(403);

    // Warehouse CAN read sales orders, CANNOT write sales orders, CANNOT read invoices
    expect(
      (await app.request("/api/sales-orders", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(200);
    expect(
      (
        await app.request("/api/sales-orders", {
          method: "POST",
          headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
          body: JSON.stringify({
            customerId: customer.id,
            documentDate: yesterday,
            lines: [{ productId: prodCaf.id, quantityMilli: 1_000 }],
          }),
        })
      ).status,
    ).toBe(403);
    expect(
      (await app.request("/api/invoices", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(403);
  });
});
