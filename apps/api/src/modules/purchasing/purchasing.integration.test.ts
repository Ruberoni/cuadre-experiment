import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("purchasing + inventory + exchange-rates integration (Postgres)", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let app: ReturnType<typeof createApp>;
  let adminCookie: string;
  let purchasingCookie: string;
  let warehouseCookie: string;
  let salesCookie: string;

  beforeAll(async () => {
    ctx = await setupTestDb();
    app = createApp(ctx.db);
    adminCookie = await signInAs(app, "admin@cuadre.test");
    purchasingCookie = await signInAs(app, "compras@cuadre.test");
    warehouseCookie = await signInAs(app, "almacen@cuadre.test");
    salesCookie = await signInAs(app, "ventas@cuadre.test");
  });

  beforeEach(async () => {
    await ctx.resetAllDomainData();
  });

  afterAll(async () => {
    await ctx.close();
  });

  async function seedBaseMasterData() {
    const today = todayVenezuelaIsoDate();
    const yesterday = addDaysToIsoDate(today, -1);

    const rate1Res = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: yesterday, rate: "40.00000000" }),
    });
    const rate1 = ((await rate1Res.json()) as { item: { id: string } }).item;

    const rate2Res = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: today, rate: "50.00000000" }),
    });
    const rate2 = ((await rate2Res.json()) as { item: { id: string } }).item;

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

    const prodUnitRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "CAF-001",
        name: "Café Molido 500 g",
        unitOfMeasure: "UNIT",
        salePriceMinor: 800,
        ivaRate: "GENERAL",
      }),
    });
    const prodUnit = ((await prodUnitRes.json()) as { item: { id: string } }).item;

    const prodKgRes = await app.request("/api/products", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        sku: "ARR-001",
        name: "Arroz Blanco",
        unitOfMeasure: "KILOGRAM",
        salePriceMinor: 200,
        ivaRate: "EXEMPT",
      }),
    });
    const prodKg = ((await prodKgRes.json()) as { item: { id: string } }).item;

    return { today, yesterday, rate1, rate2, supplier, prodUnit, prodKg };
  }

  it("runs USD PO -> partial Goods Receipt -> freezes rate, posts Kardex, updates weighted average cost, closes PO, opens payable", async () => {
    const { today, yesterday, rate1, rate2, supplier, prodUnit } = await seedBaseMasterData();

    // 1. Purchasing creates Draft PO in USD: 10 units @ $5.00 (GENERAL 16% IVA)
    const createPoRes = await app.request("/api/purchase-orders", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: supplier.id,
        currency: "USD",
        documentDate: yesterday,
        lines: [{ productId: prodUnit.id, quantityMilli: 10_000, unitCostMinor: 500 }],
      }),
    });
    expect(createPoRes.status).toBe(201);
    const po = (
      (await createPoRes.json()) as {
        item: {
          id: string;
          status: string;
          subtotalMinor: number;
          ivaTotalMinor: number;
          totalMinor: number;
          lines: { id: string }[];
        };
      }
    ).item;
    expect(po.status).toBe("DRAFT");
    expect(po.subtotalMinor).toBe(5_000);
    expect(po.ivaTotalMinor).toBe(800); // 16% of $50.00
    expect(po.totalMinor).toBe(5_800);

    // Warehouse cannot create GR against a Draft PO
    const grDraftPoRes = await app.request("/api/goods-receipts", {
      method: "POST",
      headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: po.id,
        documentDate: today,
        supplierInvoiceNumber: "FAC-001",
        controlNumber: "00-0001",
        lines: [
          {
            purchaseOrderLineId: po.lines[0]?.id,
            receivedQuantityMilli: 10_000,
            unitCostMinor: 500,
          },
        ],
      }),
    });
    expect(grDraftPoRes.status).toBe(409);

    // 2. Purchasing issues PO -> freezes yesterday's rate (40.00)
    const issuePoRes = await app.request(`/api/purchase-orders/${po.id}/issue`, {
      method: "POST",
      headers: { Cookie: purchasingCookie },
    });
    expect(issuePoRes.status).toBe(200);
    const issuedPo = ((await issuePoRes.json()) as { item: { status: string; frozenRate: string } })
      .item;
    expect(issuedPo.status).toBe("ISSUED");
    expect(issuedPo.frozenRate).toBe("40.00000000");

    // Yesterday's rate is now frozen -> cannot be edited
    const editFrozenRate = await app.request(`/api/exchange-rates/${rate1.id}`, {
      method: "PATCH",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ rate: "41.00" }),
    });
    expect(editFrozenRate.status).toBe(409);
    expect(await editFrozenRate.json()).toEqual({ error: "EXCHANGE_RATE_FROZEN" });

    // Issued PO is immutable
    const editIssuedPo = await app.request(`/api/purchase-orders/${po.id}`, {
      method: "PATCH",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ notes: "try mutate" }),
    });
    expect(editIssuedPo.status).toBe(409);

    // 3. Warehouse creates Goods Receipt receiving 10 units @ $5.00 (today's date)
    const createGrRes = await app.request("/api/goods-receipts", {
      method: "POST",
      headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: po.id,
        documentDate: today,
        supplierInvoiceNumber: "FAC-1001",
        controlNumber: "00-1001",
        lines: [
          {
            purchaseOrderLineId: po.lines[0]?.id,
            receivedQuantityMilli: 10_000,
            unitCostMinor: 500,
          },
        ],
      }),
    });
    expect(createGrRes.status).toBe(201);
    const gr = (
      (await createGrRes.json()) as { item: { id: string; outstandingBalanceMinor: number } }
    ).item;
    expect(gr.outstandingBalanceMinor).toBe(0); // Draft has no payable balance

    // 4. Warehouse issues GR -> freezes today's rate (50.00), posts Kardex excluding IVA ($5.00), opens payable ($58.00)
    const issueGrRes = await app.request(`/api/goods-receipts/${gr.id}/issue`, {
      method: "POST",
      headers: { Cookie: warehouseCookie },
    });
    expect(issueGrRes.status).toBe(200);
    const issuedGr = (
      (await issueGrRes.json()) as {
        item: {
          status: string;
          frozenRate: string;
          totalMinor: number;
          outstandingBalanceMinor: number;
        };
      }
    ).item;
    expect(issuedGr.status).toBe("ISSUED");
    expect(issuedGr.frozenRate).toBe("50.00000000");
    expect(issuedGr.totalMinor).toBe(5_800);
    expect(issuedGr.outstandingBalanceMinor).toBe(5_800);

    // Today's rate is now frozen too
    const editRate2 = await app.request(`/api/exchange-rates/${rate2.id}`, {
      method: "PATCH",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ rate: "51.00" }),
    });
    expect(editRate2.status).toBe(409);

    // 5. Second PO in VES (10 units @ Bs. 350,00 = Bs. 3.500,00 excl IVA -> at rate 50.00 = $70.00 -> $7.00/unit!)
    // Combined with 10 units @ $5.00 -> 20 units, $120.00 total value -> $6.00 weighted average!
    const po2Res = await app.request("/api/purchase-orders", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        supplierId: supplier.id,
        currency: "VES",
        documentDate: yesterday, // PO freezes 40.00, but GR will freeze 50.00!
        lines: [{ productId: prodUnit.id, quantityMilli: 10_000, unitCostMinor: 35_000 }],
      }),
    });
    const po2 = ((await po2Res.json()) as { item: { id: string; lines: { id: string }[] } }).item;
    await app.request(`/api/purchase-orders/${po2.id}/issue`, {
      method: "POST",
      headers: { Cookie: purchasingCookie },
    });

    const gr2Res = await app.request("/api/goods-receipts", {
      method: "POST",
      headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: po2.id,
        documentDate: today, // Uses today's rate 50.00, NOT PO's 40.00 (ADR-007!)
        supplierInvoiceNumber: "FAC-1002",
        controlNumber: "00-1002",
        lines: [
          {
            purchaseOrderLineId: po2.lines[0]?.id,
            receivedQuantityMilli: 10_000,
            unitCostMinor: 35_000,
          },
        ],
      }),
    });
    const gr2 = ((await gr2Res.json()) as { item: { id: string } }).item;
    const issueGr2Res = await app.request(`/api/goods-receipts/${gr2.id}/issue`, {
      method: "POST",
      headers: { Cookie: warehouseCookie },
    });
    expect(issueGr2Res.status).toBe(200);

    // 6. Verify Kardex: 2 inbound movements, 20 units onHand, $120.00 total value, $6.00 average cost!
    const kardexRes = await app.request(`/api/inventory/kardex/${prodUnit.id}`, {
      headers: { Cookie: warehouseCookie },
    });
    expect(kardexRes.status).toBe(200);
    const kardex = (await kardexRes.json()) as {
      balance: { onHandMilli: number; totalValueUsdMinor: number; averageCostUsdMinor: number };
      movements: { totalCostUsdMinor: number; balanceAverageCostUsdMinor: number }[];
    };
    expect(kardex.balance.onHandMilli).toBe(20_000);
    expect(kardex.balance.totalValueUsdMinor).toBe(12_000);
    expect(kardex.balance.averageCostUsdMinor).toBe(600);
    expect(kardex.movements).toHaveLength(2);
    expect(kardex.movements[0]?.totalCostUsdMinor).toBe(5_000);
    expect(kardex.movements[1]?.totalCostUsdMinor).toBe(7_000);
    expect(kardex.movements[1]?.balanceAverageCostUsdMinor).toBe(600);

    // Second GR for already-closed PO fails with 409
    const dupGrRes = await app.request("/api/goods-receipts", {
      method: "POST",
      headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        purchaseOrderId: po.id,
        documentDate: today,
        supplierInvoiceNumber: "FAC-DUP",
        controlNumber: "00-DUP",
        lines: [
          {
            purchaseOrderLineId: po.lines[0]?.id,
            receivedQuantityMilli: 1_000,
            unitCostMinor: 500,
          },
        ],
      }),
    });
    expect(dupGrRes.status).toBe(409);
  });

  it("enforces role matrix across PO, GR, Kardex, and OnHand endpoints", async () => {
    const { prodUnit } = await seedBaseMasterData();

    // Sales cannot read POs, GRs, or Kardex, but CAN read inventory balances (on_hand)
    expect(
      (await app.request("/api/purchase-orders", { headers: { Cookie: salesCookie } })).status,
    ).toBe(403);
    expect(
      (await app.request("/api/goods-receipts", { headers: { Cookie: salesCookie } })).status,
    ).toBe(403);
    expect(
      (
        await app.request(`/api/inventory/kardex/${prodUnit.id}`, {
          headers: { Cookie: salesCookie },
        })
      ).status,
    ).toBe(403);
    expect(
      (await app.request("/api/inventory/balances", { headers: { Cookie: salesCookie } })).status,
    ).toBe(200);

    // Warehouse can read POs, cannot create POs
    expect(
      (await app.request("/api/purchase-orders", { headers: { Cookie: warehouseCookie } })).status,
    ).toBe(200);
    expect(
      (
        await app.request("/api/purchase-orders", {
          method: "POST",
          headers: { Cookie: warehouseCookie, "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(403);

    // Purchasing can read GRs, cannot create GRs
    expect(
      (await app.request("/api/goods-receipts", { headers: { Cookie: purchasingCookie } })).status,
    ).toBe(200);
    expect(
      (
        await app.request("/api/goods-receipts", {
          method: "POST",
          headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
          body: JSON.stringify({}),
        })
      ).status,
    ).toBe(403);
  });
});
