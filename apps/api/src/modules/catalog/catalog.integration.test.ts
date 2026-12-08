import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("Auth, RBAC, and Catalog integration (PostgreSQL)", () => {
  let app: ReturnType<typeof createApp>;
  let resetCatalog: () => Promise<void>;
  let closeDb: () => Promise<void>;

  beforeAll(async () => {
    const setup = await setupTestDb();
    app = createApp(setup.db);
    resetCatalog = setup.resetCatalog;
    closeDb = setup.close;
  });

  beforeEach(async () => {
    await resetCatalog();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("allows /api/health without authentication and rejects unauthenticated /api/* routes with 401", async () => {
    const health = await app.request("/api/health");
    expect(health.status).toBe(200);
    expect(await health.json()).toEqual({ status: "ok" });

    const me = await app.request("/api/me");
    expect(me.status).toBe(401);
    expect(await me.json()).toEqual({ error: "UNAUTHORIZED" });

    const products = await app.request("/api/products");
    expect(products.status).toBe(401);
  });

  it("blocks public sign-up with 403", async () => {
    const res = await app.request("/api/auth/sign-up/email", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        email: "attacker@cuadre.test",
        password: "password1234",
        name: "Attacker",
      }),
    });
    expect(res.status).toBe(403);
  });

  it("authenticates seeded users and returns their fixed role on /api/me", async () => {
    const cookie = await signInAs(app, "ventas@cuadre.test");
    const me = await app.request("/api/me", {
      headers: { Cookie: cookie },
    });
    expect(me.status).toBe(200);
    const body = (await me.json()) as { user: { email: string; role: string } };
    expect(body.user.email).toBe("ventas@cuadre.test");
    expect(body.user.role).toBe("sales");
  });

  it("allows admin to create, list, search, get, and update products", async () => {
    const adminCookie = await signInAs(app, "admin@cuadre.test");

    // Create
    const createRes = await app.request("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        sku: "har-100",
        name: "Harina Precocida 1 kg",
        unitOfMeasure: "UNIT",
        salePriceMinor: 155,
        ivaRate: "EXEMPT",
      }),
    });
    expect(createRes.status).toBe(201);
    const created = (await createRes.json()) as {
      item: {
        id: string;
        sku: string;
        name: string;
        unitOfMeasure: string;
        salePriceMinor: number;
        salePriceCurrency: string;
        ivaRate: string;
      };
    };
    expect(created.item.sku).toBe("HAR-100");
    expect(created.item.salePriceMinor).toBe(155);
    expect(created.item.salePriceCurrency).toBe("USD");

    // Duplicate SKU -> 409
    const dupRes = await app.request("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        sku: "HAR-100",
        name: "Duplicado",
        unitOfMeasure: "UNIT",
        salePriceMinor: 200,
        ivaRate: "GENERAL",
      }),
    });
    expect(dupRes.status).toBe(409);
    expect(await dupRes.json()).toEqual({ error: "DUPLICATE_SKU" });

    // List & Search
    const listRes = await app.request("/api/products?search=harina", {
      headers: { Cookie: adminCookie },
    });
    expect(listRes.status).toBe(200);
    const listBody = (await listRes.json()) as { items: Array<{ id: string }> };
    expect(listBody.items).toHaveLength(1);
    expect(listBody.items[0]?.id).toBe(created.item.id);

    // Update
    const patchRes = await app.request(`/api/products/${created.item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        name: "Harina de Maíz Amarilla 1 kg",
        salePriceMinor: 175,
        ivaRate: "REDUCED",
      }),
    });
    expect(patchRes.status).toBe(200);
    const updated = (await patchRes.json()) as {
      item: { name: string; salePriceMinor: number; ivaRate: string };
    };
    expect(updated.item.name).toBe("Harina de Maíz Amarilla 1 kg");
    expect(updated.item.salePriceMinor).toBe(175);
    expect(updated.item.ivaRate).toBe("REDUCED");

    // Get by ID
    const getRes = await app.request(`/api/products/${created.item.id}`, {
      headers: { Cookie: adminCookie },
    });
    expect(getRes.status).toBe(200);
    const fetched = (await getRes.json()) as { item: { sku: string; salePriceMinor: number } };
    expect(fetched.item.sku).toBe("HAR-100");
    expect(fetched.item.salePriceMinor).toBe(175);
  });

  it("enforces role matrix: non-admin roles can read products but get 403 on write", async () => {
    const adminCookie = await signInAs(app, "admin@cuadre.test");
    const createRes = await app.request("/api/products", {
      method: "POST",
      headers: { "Content-Type": "application/json", Cookie: adminCookie },
      body: JSON.stringify({
        sku: "CAF-010",
        name: "Café Molido 500 g",
        unitOfMeasure: "UNIT",
        salePriceMinor: 600,
        ivaRate: "GENERAL",
      }),
    });
    const { item } = (await createRes.json()) as { item: { id: string } };

    for (const email of ["ventas@cuadre.test", "compras@cuadre.test", "almacen@cuadre.test"]) {
      const cookie = await signInAs(app, email);

      const readRes = await app.request("/api/products", {
        headers: { Cookie: cookie },
      });
      expect(readRes.status).toBe(200);

      const postRes = await app.request("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({
          sku: "NOPE-1",
          name: "Sin permiso",
          unitOfMeasure: "UNIT",
          salePriceMinor: 100,
          ivaRate: "GENERAL",
        }),
      });
      expect(postRes.status).toBe(403);
      expect(await postRes.json()).toEqual({ error: "FORBIDDEN" });

      const patchRes = await app.request(`/api/products/${item.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Cookie: cookie },
        body: JSON.stringify({ name: "Intento no autorizado" }),
      });
      expect(patchRes.status).toBe(403);
    }
  });
});
