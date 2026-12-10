import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("partners module integration (Postgres)", () => {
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

  it("creates, normalizes RIF, rejects invalid check digit and duplicate RIF", async () => {
    const badRif = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00006372-0",
        legalName: "Bad Check Digit C.A.",
        isSupplier: true,
        isCustomer: false,
      }),
    });
    expect(badRif.status).toBe(400);

    const createdRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "j000063729",
        legalName: "Alimentos Andinos C.A.",
        isSupplier: true,
        isCustomer: false,
      }),
    });
    expect(createdRes.status).toBe(201);
    const created = (await createdRes.json()) as { item: { id: string; rif: string } };
    expect(created.item.rif).toBe("J-00006372-9");

    const dupRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00006372-9",
        legalName: "Otra Empresa C.A.",
        isSupplier: false,
        isCustomer: true,
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toEqual({ error: "DUPLICATE_RIF" });
  });

  it("enforces role matrix strictly between suppliers and customers", async () => {
    // Seed one supplier and one customer as admin
    const supRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00006372-9",
        legalName: "Proveedor Uno C.A.",
        isSupplier: true,
        isCustomer: false,
      }),
    });
    expect(supRes.status).toBe(201);
    const supplier = ((await supRes.json()) as { item: { id: string } }).item;

    const custRes = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "G-20000110-0",
        legalName: "Cliente Uno C.A.",
        isSupplier: false,
        isCustomer: true,
      }),
    });
    expect(custRes.status).toBe(201);

    // Warehouse cannot access /api/partners at all
    const whRes = await app.request("/api/partners", { headers: { Cookie: warehouseCookie } });
    expect(whRes.status).toBe(403);

    // Sales sees only customers, cannot query suppliers or create supplier
    const salesList = await app.request("/api/partners", { headers: { Cookie: salesCookie } });
    expect(salesList.status).toBe(200);
    const salesItems = ((await salesList.json()) as { items: { isCustomer: boolean }[] }).items;
    expect(salesItems).toHaveLength(1);
    expect(salesItems[0]?.isCustomer).toBe(true);

    const salesSupFilter = await app.request("/api/partners?type=supplier", {
      headers: { Cookie: salesCookie },
    });
    expect(salesSupFilter.status).toBe(403);

    const salesCreateSup = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00124134-5",
        legalName: "Forbidden Supplier C.A.",
        isSupplier: true,
        isCustomer: false,
      }),
    });
    expect(salesCreateSup.status).toBe(403);

    const salesEditSup = await app.request(`/api/partners/${supplier.id}`, {
      method: "PATCH",
      headers: { Cookie: salesCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ legalName: "Hacked" }),
    });
    expect(salesEditSup.status).toBe(403);

    // Purchasing sees only suppliers and can create suppliers, not customers
    const purList = await app.request("/api/partners", { headers: { Cookie: purchasingCookie } });
    expect(purList.status).toBe(200);
    const purItems = ((await purList.json()) as { items: { isSupplier: boolean }[] }).items;
    expect(purItems).toHaveLength(1);
    expect(purItems[0]?.isSupplier).toBe(true);

    const purCreateCust = await app.request("/api/partners", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({
        rif: "J-00124134-5",
        legalName: "Forbidden Customer C.A.",
        isSupplier: false,
        isCustomer: true,
      }),
    });
    expect(purCreateCust.status).toBe(403);
  });
});
