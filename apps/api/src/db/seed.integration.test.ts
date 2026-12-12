import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  listPayableBalances,
  listPayments,
  listReceipts,
  listReceivableBalances,
} from "../modules/billing/index.ts";
import { listAllProducts } from "../modules/catalog/index.ts";
import { getKardexForProduct } from "../modules/inventory/index.ts";
import { listAllPartners } from "../modules/partners/index.ts";
import { listGoodsReceipts, listPurchaseOrders } from "../modules/purchasing/index.ts";
import { listInvoices, listSalesOrders } from "../modules/sales/index.ts";
import { setupTestDb } from "../test/test-db.ts";
import type { Database } from "./client.ts";
import { SEED_PARTNERS, SEED_PRODUCTS, seedDatabase } from "./seed.ts";

describe("Realistic idempotent demo seed (PostgreSQL)", () => {
  let db: Database;
  let resetAllDomainData: () => Promise<void>;
  let closeDb: () => Promise<void>;

  beforeAll(async () => {
    const setup = await setupTestDb();
    db = setup.db;
    resetAllDomainData = setup.resetAllDomainData;
    closeDb = setup.close;
  });

  beforeEach(async () => {
    await resetAllDomainData();
  });

  afterAll(async () => {
    await closeDb();
  });

  it("populates full realistic demo dataset and is strictly idempotent on re-run", async () => {
    await seedDatabase(db);

    const captureSnapshot = async () => {
      const products = await listAllProducts(db);
      const partners = await listAllPartners(db);
      const pos = await listPurchaseOrders(db);
      const grs = await listGoodsReceipts(db);
      const sos = await listSalesOrders(db);
      const invoices = await listInvoices(db);
      const receipts = await listReceipts(db);
      const payments = await listPayments(db);
      const receivables = await listReceivableBalances(db);
      const payables = await listPayableBalances(db);

      if (
        !products.ok ||
        !partners.ok ||
        !pos.ok ||
        !grs.ok ||
        !sos.ok ||
        !invoices.ok ||
        !receipts.ok ||
        !payments.ok ||
        !receivables.ok ||
        !payables.ok
      ) {
        throw new Error("Failed to read seeded state");
      }

      const har = products.value.find((p) => p.sku === "HAR-001");
      if (!har) throw new Error("HAR-001 missing");
      const harKardex = await getKardexForProduct(db, har.id);
      if (!harKardex.ok) throw new Error("HAR-001 kardex failed");

      return {
        productCount: products.value.length,
        partnerCount: partners.value.length,
        poCount: pos.value.length,
        grCount: grs.value.length,
        soCount: sos.value.length,
        invoiceCount: invoices.value.length,
        invoiceNumbers: invoices.value.map((i) => i.invoiceNumber).sort(),
        receiptCount: receipts.value.length,
        paymentCount: payments.value.length,
        receivablesTotals: receivables.value.totals,
        payablesTotals: payables.value.totals,
        harOnHandMilli: harKardex.value.balance.onHandMilli,
        harAvgCostUsdMinor: harKardex.value.balance.averageCostUsdMinor,
        harMovementsCount: harKardex.value.movements.length,
        usdReceiptsWithIgtf: receipts.value.filter(
          (r) => r.currency === "USD" && r.igtfAmountMinor > 0n,
        ).length,
        vesReceiptsZeroIgtf: receipts.value.filter(
          (r) => r.currency === "VES" && r.igtfAmountMinor === 0n,
        ).length,
        usdInvoicesCount: invoices.value.filter((i) => i.currency === "USD").length,
        vesInvoicesCount: invoices.value.filter((i) => i.currency === "VES").length,
      };
    };

    const first = await captureSnapshot();

    // Verify rich realistic coverage
    expect(first.productCount).toBe(SEED_PRODUCTS.length);
    expect(first.partnerCount).toBe(SEED_PARTNERS.length);
    expect(first.poCount).toBe(5);
    expect(first.grCount).toBe(3);
    expect(first.soCount).toBe(5);
    expect(first.invoiceCount).toBe(3);
    expect(first.invoiceNumbers).toEqual(["00000001", "00000002", "00000003"]);
    expect(first.usdInvoicesCount).toBe(2);
    expect(first.vesInvoicesCount).toBe(1);
    expect(first.receiptCount).toBe(3);
    expect(first.usdReceiptsWithIgtf).toBe(2);
    expect(first.vesReceiptsZeroIgtf).toBe(1);
    expect(first.paymentCount).toBe(3);

    // Open balances exist in both USD and VES for both receivables and payables
    expect(first.receivablesTotals.usdOutstandingMinor).toBeGreaterThan(0);
    expect(first.receivablesTotals.vesOutstandingMinor).toBeGreaterThan(0);
    expect(first.payablesTotals.usdOutstandingMinor).toBeGreaterThan(0);
    expect(first.payablesTotals.vesOutstandingMinor).toBeGreaterThan(0);

    // HAR-001 received 120 (USD) + 80 (VES) - 40 (sold) = 160 units on hand across 3 Kardex movements
    expect(first.harOnHandMilli).toBe(160_000n);
    expect(first.harAvgCostUsdMinor).toBeGreaterThan(0n);
    expect(first.harMovementsCount).toBe(3);

    // Re-running seed must be 100% idempotent
    await seedDatabase(db);
    const second = await captureSnapshot();
    expect(second).toEqual(first);
  });
});
