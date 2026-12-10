import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../../app.ts";
import { setupTestDb, signInAs } from "../../test/test-db.ts";

describe("exchange-rates module integration (Postgres)", () => {
  let ctx: Awaited<ReturnType<typeof setupTestDb>>;
  let app: ReturnType<typeof createApp>;
  let adminCookie: string;
  let purchasingCookie: string;
  let salesCookie: string;

  beforeAll(async () => {
    ctx = await setupTestDb();
    app = createApp(ctx.db);
    adminCookie = await signInAs(app, "admin@cuadre.test");
    purchasingCookie = await signInAs(app, "compras@cuadre.test");
    salesCookie = await signInAs(app, "ventas@cuadre.test");
  });

  beforeEach(async () => {
    await ctx.resetAllDomainData();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it("records, lists, looks up latest rate on or before date, and enforces 7-day-ahead limit", async () => {
    const today = todayVenezuelaIsoDate();
    const yesterday = addDaysToIsoDate(today, -1);
    const plusSeven = addDaysToIsoDate(today, 7);
    const plusEight = addDaysToIsoDate(today, 8);

    // No rates yet -> MISSING_EXCHANGE_RATE
    const missingRes = await app.request(`/api/exchange-rates/lookup?date=${today}`, {
      headers: { Cookie: adminCookie },
    });
    expect(missingRes.status).toBe(422);
    expect(await missingRes.json()).toEqual({ error: "MISSING_EXCHANGE_RATE" });

    // Record yesterday's rate
    const createRes = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: yesterday, rate: "36.50123456" }),
    });
    expect(createRes.status).toBe(201);
    const createdBody = (await createRes.json()) as {
      item: { id: string; effectiveDate: string; rate: string; frozen: boolean };
    };
    expect(createdBody.item.rate).toBe("36.50123456");
    expect(createdBody.item.frozen).toBe(false);

    // Duplicate date -> 409
    const dupRes = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: yesterday, rate: "37.00" }),
    });
    expect(dupRes.status).toBe(409);

    // Lookup for today falls back to yesterday's rate
    const lookupToday = await app.request(`/api/exchange-rates/lookup?date=${today}`, {
      headers: { Cookie: salesCookie },
    });
    expect(lookupToday.status).toBe(200);
    const lookupBody = (await lookupToday.json()) as {
      item: { effectiveDate: string; rate: string };
    };
    expect(lookupBody.item.effectiveDate).toBe(yesterday);
    expect(lookupBody.item.rate).toBe("36.50123456");

    // Up to 7 days ahead is allowed
    const futureOk = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: plusSeven, rate: "41.25" }),
    });
    expect(futureOk.status).toBe(201);

    // 8 days ahead is rejected
    const futureBad = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: plusEight, rate: "42.00" }),
    });
    expect(futureBad.status).toBe(400);

    // Unfrozen rate can be corrected
    const updateRes = await app.request(`/api/exchange-rates/${createdBody.item.id}`, {
      method: "PATCH",
      headers: { Cookie: adminCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ rate: "36.75" }),
    });
    expect(updateRes.status).toBe(200);
    const updatedBody = (await updateRes.json()) as { item: { rate: string } };
    expect(updatedBody.item.rate).toBe("36.75000000");
  });

  it("enforces role permissions (only admin can write exchange rates)", async () => {
    const today = todayVenezuelaIsoDate();
    const res = await app.request("/api/exchange-rates", {
      method: "POST",
      headers: { Cookie: purchasingCookie, "Content-Type": "application/json" },
      body: JSON.stringify({ effectiveDate: today, rate: "40.00" }),
    });
    expect(res.status).toBe(403);

    const listRes = await app.request("/api/exchange-rates", {
      headers: { Cookie: purchasingCookie },
    });
    expect(listRes.status).toBe(200);
  });
});
