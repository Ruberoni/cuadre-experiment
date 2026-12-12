import { fileURLToPath } from "node:url";
import type { DocumentCurrency, Role } from "@cuadre/contracts";
import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { eq } from "drizzle-orm";
import { user as userTable } from "../auth/auth.table.ts";
import { createAuth } from "../auth/auth.ts";
import {
  createPayment,
  createReceipt,
  issuePayment,
  issueReceipt,
  listPayments,
  listReceipts,
} from "../modules/billing/index.ts";
import {
  createCatalogProduct,
  listAllProducts,
  type Product,
  type ProductInput,
} from "../modules/catalog/index.ts";
import {
  type RecordExchangeRateInput,
  recordBcvExchangeRate,
} from "../modules/exchange-rates/index.ts";
import {
  createMasterPartner,
  listAllPartners,
  type Partner,
  type PartnerInput,
} from "../modules/partners/index.ts";
import {
  createGoodsReceipt,
  createPurchaseOrder,
  type GoodsReceipt,
  issueGoodsReceipt,
  issuePurchaseOrder,
  listGoodsReceipts,
  listPurchaseOrders,
  type PurchaseOrder,
} from "../modules/purchasing/index.ts";
import {
  createInvoice,
  createSalesOrder,
  type Invoice,
  issueInvoice,
  issueSalesOrder,
  listInvoices,
  listSalesOrders,
  type SalesOrder,
} from "../modules/sales/index.ts";
import { createDb, type Database } from "./client.ts";

export const DEMO_PASSWORD = "cuadre-demo-2026";

export const DEMO_USERS: readonly {
  readonly email: string;
  readonly name: string;
  readonly role: Role;
}[] = [
  { email: "admin@cuadre.test", name: "Administrador Cuadre", role: "admin" },
  { email: "ventas@cuadre.test", name: "Usuario Ventas", role: "sales" },
  { email: "compras@cuadre.test", name: "Usuario Compras", role: "purchasing" },
  { email: "almacen@cuadre.test", name: "Usuario Almacén", role: "warehouse" },
];

export const SEED_PRODUCTS: readonly ProductInput[] = [
  {
    sku: "HAR-001",
    name: "Harina de Maíz Precocida 1 kg",
    unitOfMeasure: "UNIT",
    salePriceMinor: 145,
    ivaRate: "EXEMPT",
  },
  {
    sku: "ACE-001",
    name: "Aceite Vegetal Comestible 1 L",
    unitOfMeasure: "LITER",
    salePriceMinor: 320,
    ivaRate: "EXEMPT",
  },
  {
    sku: "ARR-001",
    name: "Arroz Blanco Tipo I 1 kg",
    unitOfMeasure: "KILOGRAM",
    salePriceMinor: 160,
    ivaRate: "EXEMPT",
  },
  {
    sku: "CAF-001",
    name: "Café Molido Gourmet 500 g",
    unitOfMeasure: "UNIT",
    salePriceMinor: 650,
    ivaRate: "GENERAL",
  },
  {
    sku: "REF-006",
    name: "Refresco Cola 2 L (Caja x 6)",
    unitOfMeasure: "BOX",
    salePriceMinor: 1180,
    ivaRate: "GENERAL",
  },
  {
    sku: "AZU-020",
    name: "Azúcar Refinada (Bulto 20 kg)",
    unitOfMeasure: "BULK",
    salePriceMinor: 2450,
    ivaRate: "REDUCED",
  },
  {
    sku: "QUE-001",
    name: "Queso Blanco Semiduro (Al peso)",
    unitOfMeasure: "KILOGRAM",
    salePriceMinor: 780,
    ivaRate: "REDUCED",
  },
  {
    sku: "DET-012",
    name: "Detergente Líquido 1 L (Caja x 12)",
    unitOfMeasure: "BOX",
    salePriceMinor: 2800,
    ivaRate: "GENERAL",
  },
];

export const SEED_PARTNERS: readonly PartnerInput[] = [
  {
    rif: "J-00006372-9",
    legalName: "Alimentos Andinos C.A.",
    isSupplier: true,
    isCustomer: false,
    address: "Zona Industrial Los Cortijos, Caracas",
    phone: "0212-2394500",
    email: "ventas@alimentosandinos.test",
  },
  {
    rif: "J-00124134-5",
    legalName: "Distribuidora Central de Víveres S.A.",
    isSupplier: true,
    isCustomer: true,
    address: "Av. Bolívar Norte, Valencia, Carabobo",
    phone: "0241-8241100",
    email: "contacto@distribuidoracentral.test",
  },
  {
    rif: "G-20000110-0",
    legalName: "Supermercados El Ávila C.A.",
    isSupplier: false,
    isCustomer: true,
    address: "Av. Francisco de Miranda, Chacao, Caracas",
    phone: "0212-2658800",
    email: "compras@supermercadosavila.test",
  },
  {
    rif: "J-31245678-7",
    legalName: "Lácteos y Granos del Llano C.A.",
    isSupplier: true,
    isCustomer: false,
    address: "Zona Industrial San Vicente, Maracay, Aragua",
    phone: "0243-5514200",
    email: "despacho@lacteosllano.test",
  },
  {
    rif: "J-40567890-9",
    legalName: "Abastos y Bodegón La Castellana C.A.",
    isSupplier: false,
    isCustomer: true,
    address: "Av. Principal de La Castellana, Caracas",
    phone: "0212-2671940",
    email: "administracion@lacastellana.test",
  },
  {
    rif: "J-50192837-1",
    legalName: "Automercados Plaza del Este C.A.",
    isSupplier: false,
    isCustomer: true,
    address: "Av. Río de Janeiro, Las Mercedes, Caracas",
    phone: "0212-9932100",
    email: "pagos@plazadeleste.test",
  },
];

function mustGet<T>(map: Map<string, T>, key: string, label: string): T {
  const found = map.get(key);
  if (!found) {
    throw new Error(`Seed missing required ${label}: ${key}`);
  }
  return found;
}

async function ensurePurchaseOrder(
  db: Database,
  existingList: readonly PurchaseOrder[],
  spec: {
    readonly notes: string;
    readonly supplierId: string;
    readonly currency: DocumentCurrency;
    readonly documentDate: string;
    readonly shouldIssue: boolean;
    readonly lines: readonly {
      readonly productId: string;
      readonly quantityMilli: number;
      readonly unitCostMinor: number;
    }[];
  },
  today: string,
): Promise<PurchaseOrder> {
  const existing = existingList.find((po) => po.notes === spec.notes);
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issuePurchaseOrder(db, existing.id);
      if (!issued.ok) {
        throw new Error(`Failed to issue existing seeded PO (${spec.notes}): ${issued.error}`);
      }
      return issued.value;
    }
    return existing;
  }

  const created = await createPurchaseOrder(
    db,
    {
      supplierId: spec.supplierId,
      currency: spec.currency,
      documentDate: spec.documentDate,
      notes: spec.notes,
      lines: [...spec.lines],
    },
    today,
  );
  if (!created.ok) {
    throw new Error(`Failed to create seeded PO (${spec.notes}): ${JSON.stringify(created)}`);
  }

  if (!spec.shouldIssue) {
    return created.value;
  }

  const issued = await issuePurchaseOrder(db, created.value.id);
  if (!issued.ok) {
    throw new Error(`Failed to issue seeded PO (${spec.notes}): ${issued.error}`);
  }
  return issued.value;
}

async function ensureGoodsReceipt(
  db: Database,
  existingList: readonly GoodsReceipt[],
  po: PurchaseOrder,
  spec: {
    readonly documentDate: string;
    readonly supplierInvoiceNumber: string;
    readonly controlNumber: string;
    readonly notes: string;
    readonly shouldIssue: boolean;
    readonly lineOverrides?: Readonly<
      Record<string, { readonly receivedQuantityMilli?: number; readonly unitCostMinor?: number }>
    >;
  },
  today: string,
): Promise<GoodsReceipt> {
  const existing = existingList.find(
    (gr) => gr.purchaseOrderId === po.id || gr.supplierInvoiceNumber === spec.supplierInvoiceNumber,
  );
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issueGoodsReceipt(db, existing.id);
      if (!issued.ok) {
        throw new Error(
          `Failed to issue existing seeded GR (${spec.supplierInvoiceNumber}): ${issued.error}`,
        );
      }
      return issued.value;
    }
    return existing;
  }

  const lines = po.lines.map((poLine) => {
    const override = spec.lineOverrides?.[poLine.productSku];
    return {
      purchaseOrderLineId: poLine.id,
      receivedQuantityMilli: override?.receivedQuantityMilli ?? Number(poLine.quantityMilli),
      unitCostMinor: override?.unitCostMinor ?? Number(poLine.unitCostMinor),
    };
  });

  const created = await createGoodsReceipt(
    db,
    {
      purchaseOrderId: po.id,
      documentDate: spec.documentDate,
      supplierInvoiceNumber: spec.supplierInvoiceNumber,
      controlNumber: spec.controlNumber,
      notes: spec.notes,
      lines,
    },
    today,
  );
  if (!created.ok) {
    throw new Error(
      `Failed to create seeded GR (${spec.supplierInvoiceNumber}): ${JSON.stringify(created)}`,
    );
  }

  if (!spec.shouldIssue) {
    return created.value;
  }

  const issued = await issueGoodsReceipt(db, created.value.id);
  if (!issued.ok) {
    throw new Error(`Failed to issue seeded GR (${spec.supplierInvoiceNumber}): ${issued.error}`);
  }
  return issued.value;
}

async function ensureSalesOrder(
  db: Database,
  existingList: readonly SalesOrder[],
  spec: {
    readonly notes: string;
    readonly customerId: string;
    readonly documentDate: string;
    readonly shouldIssue: boolean;
    readonly lines: readonly {
      readonly productId: string;
      readonly quantityMilli: number;
      readonly unitPriceUsdMinor: number;
    }[];
  },
  today: string,
): Promise<SalesOrder> {
  const existing = existingList.find((so) => so.notes === spec.notes);
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issueSalesOrder(db, existing.id);
      if (!issued.ok) {
        throw new Error(`Failed to issue existing seeded SO (${spec.notes}): ${issued.error}`);
      }
      return issued.value;
    }
    return existing;
  }

  const created = await createSalesOrder(
    db,
    {
      customerId: spec.customerId,
      documentDate: spec.documentDate,
      notes: spec.notes,
      lines: [...spec.lines],
    },
    today,
  );
  if (!created.ok) {
    throw new Error(`Failed to create seeded SO (${spec.notes}): ${JSON.stringify(created)}`);
  }

  if (!spec.shouldIssue) {
    return created.value;
  }

  const issued = await issueSalesOrder(db, created.value.id);
  if (!issued.ok) {
    throw new Error(`Failed to issue seeded SO (${spec.notes}): ${issued.error}`);
  }
  return issued.value;
}

async function ensureInvoice(
  db: Database,
  existingList: readonly Invoice[],
  so: SalesOrder,
  spec: {
    readonly currency: DocumentCurrency;
    readonly documentDate: string;
    readonly notes: string;
    readonly shouldIssue: boolean;
  },
  today: string,
): Promise<Invoice> {
  const existing = existingList.find((inv) => inv.salesOrderId === so.id);
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issueInvoice(db, existing.id);
      if (!issued.ok) {
        throw new Error(`Failed to issue existing seeded Invoice (${spec.notes}): ${issued.error}`);
      }
      return issued.value;
    }
    return existing;
  }

  const created = await createInvoice(
    db,
    {
      salesOrderId: so.id,
      currency: spec.currency,
      documentDate: spec.documentDate,
      notes: spec.notes,
    },
    today,
  );
  if (!created.ok) {
    throw new Error(`Failed to create seeded Invoice (${spec.notes}): ${JSON.stringify(created)}`);
  }

  if (!spec.shouldIssue) {
    return created.value;
  }

  const issued = await issueInvoice(db, created.value.id);
  if (!issued.ok) {
    throw new Error(`Failed to issue seeded Invoice (${spec.notes}): ${issued.error}`);
  }
  return issued.value;
}

async function ensureReceipt(
  db: Database,
  existingList: readonly { id: string; invoiceId: string; notes: string | null; status: string }[],
  spec: {
    readonly invoiceId: string;
    readonly documentDate: string;
    readonly currency: DocumentCurrency;
    readonly amountMinor: number;
    readonly notes: string;
    readonly shouldIssue: boolean;
  },
  today: string,
): Promise<void> {
  const existing = existingList.find(
    (r) => r.invoiceId === spec.invoiceId && r.notes === spec.notes,
  );
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issueReceipt(db, existing.id);
      if (!issued.ok) {
        throw new Error(`Failed to issue existing seeded Receipt (${spec.notes}): ${issued.error}`);
      }
    }
    return;
  }

  const created = await createReceipt(
    db,
    {
      invoiceId: spec.invoiceId,
      documentDate: spec.documentDate,
      currency: spec.currency,
      amountMinor: spec.amountMinor,
      notes: spec.notes,
    },
    today,
  );
  if (!created.ok) {
    throw new Error(`Failed to create seeded Receipt (${spec.notes}): ${JSON.stringify(created)}`);
  }

  if (spec.shouldIssue) {
    const issued = await issueReceipt(db, created.value.id);
    if (!issued.ok) {
      throw new Error(`Failed to issue seeded Receipt (${spec.notes}): ${issued.error}`);
    }
  }
}

async function ensurePayment(
  db: Database,
  existingList: readonly {
    id: string;
    goodsReceiptId: string;
    notes: string | null;
    status: string;
  }[],
  spec: {
    readonly goodsReceiptId: string;
    readonly documentDate: string;
    readonly currency: DocumentCurrency;
    readonly amountMinor: number;
    readonly notes: string;
    readonly shouldIssue: boolean;
  },
  today: string,
): Promise<void> {
  const existing = existingList.find(
    (p) => p.goodsReceiptId === spec.goodsReceiptId && p.notes === spec.notes,
  );
  if (existing) {
    if (spec.shouldIssue && existing.status === "DRAFT") {
      const issued = await issuePayment(db, existing.id);
      if (!issued.ok) {
        throw new Error(`Failed to issue existing seeded Payment (${spec.notes}): ${issued.error}`);
      }
    }
    return;
  }

  const created = await createPayment(
    db,
    {
      goodsReceiptId: spec.goodsReceiptId,
      documentDate: spec.documentDate,
      currency: spec.currency,
      amountMinor: spec.amountMinor,
      notes: spec.notes,
    },
    today,
  );
  if (!created.ok) {
    throw new Error(`Failed to create seeded Payment (${spec.notes}): ${JSON.stringify(created)}`);
  }

  if (spec.shouldIssue) {
    const issued = await issuePayment(db, created.value.id);
    if (!issued.ok) {
      throw new Error(`Failed to issue seeded Payment (${spec.notes}): ${issued.error}`);
    }
  }
}

export async function seedDemoUsers(db: Database): Promise<void> {
  const auth = createAuth(db);

  // 1. Seed 4 role users (idempotent by email)
  for (const demoUser of DEMO_USERS) {
    const existing = await db
      .select({ id: userTable.id })
      .from(userTable)
      .where(eq(userTable.email, demoUser.email))
      .limit(1);

    if (existing.length === 0) {
      const created = await auth.api.signUpEmail({
        body: {
          email: demoUser.email,
          password: DEMO_PASSWORD,
          name: demoUser.name,
        },
      });
      await db
        .update(userTable)
        .set({ role: demoUser.role, emailVerified: true })
        .where(eq(userTable.id, created.user.id));
    } else {
      await db
        .update(userTable)
        .set({ role: demoUser.role, name: demoUser.name })
        .where(eq(userTable.email, demoUser.email));
    }
  }
}

export async function seedDatabase(db: Database): Promise<void> {
  await seedDemoUsers(db);

  // 2. Seed catalog products across all 3 IVA rates and all 5 UoMs (discrete & decimal)
  for (const product of SEED_PRODUCTS) {
    const result = await createCatalogProduct(db, product);
    if (!result.ok && result.error !== "DUPLICATE_SKU") {
      throw new Error(`Failed to seed product ${product.sku}: ${result.error}`);
    }
  }

  // 3. Seed realistic BCV exchange rate history (last 10 days up to today; tomorrow left open)
  const today = todayVenezuelaIsoDate();
  const seedRates: readonly RecordExchangeRateInput[] = [
    { effectiveDate: addDaysToIsoDate(today, -10), rate: "39.15240000" },
    { effectiveDate: addDaysToIsoDate(today, -8), rate: "39.31850000" },
    { effectiveDate: addDaysToIsoDate(today, -6), rate: "39.48600000" },
    { effectiveDate: addDaysToIsoDate(today, -4), rate: "39.67120000" },
    { effectiveDate: addDaysToIsoDate(today, -2), rate: "39.85000000" },
    { effectiveDate: addDaysToIsoDate(today, -1), rate: "39.92500000" },
    { effectiveDate: today, rate: "40.00000000" },
  ];

  for (const rate of seedRates) {
    const result = await recordBcvExchangeRate(db, rate, today);
    if (!result.ok && result.error !== "DUPLICATE_EXCHANGE_RATE") {
      throw new Error(`Failed to seed exchange rate ${rate.effectiveDate}: ${result.error}`);
    }
  }

  // 4. Seed Venezuelan suppliers and customers with valid mod-11 RIFs
  for (const partner of SEED_PARTNERS) {
    const result = await createMasterPartner(db, partner);
    if (!result.ok && result.error !== "DUPLICATE_RIF") {
      throw new Error(`Failed to seed partner ${partner.rif}: ${result.error}`);
    }
  }

  // Load master data lookups through module public APIs
  const allProductsRes = await listAllProducts(db);
  if (!allProductsRes.ok) {
    throw new Error("Failed to list products during seed");
  }
  const productsBySku = new Map<string, Product>();
  for (const p of allProductsRes.value) {
    productsBySku.set(p.sku, p);
  }

  const allPartnersRes = await listAllPartners(db);
  if (!allPartnersRes.ok) {
    throw new Error("Failed to list partners during seed");
  }
  const partnersByRif = new Map<string, Partner>();
  for (const partner of allPartnersRes.value) {
    partnersByRif.set(partner.rif, partner);
  }

  const har = mustGet(productsBySku, "HAR-001", "product");
  const ace = mustGet(productsBySku, "ACE-001", "product");
  const arr = mustGet(productsBySku, "ARR-001", "product");
  const caf = mustGet(productsBySku, "CAF-001", "product");
  const ref = mustGet(productsBySku, "REF-006", "product");
  const azu = mustGet(productsBySku, "AZU-020", "product");
  const que = mustGet(productsBySku, "QUE-001", "product");
  const det = mustGet(productsBySku, "DET-012", "product");

  const supAndinos = mustGet(partnersByRif, "J-00006372-9", "partner");
  const dualCentral = mustGet(partnersByRif, "J-00124134-5", "partner");
  const cusAvila = mustGet(partnersByRif, "G-20000110-0", "partner");
  const supLacteos = mustGet(partnersByRif, "J-31245678-7", "partner");
  const cusCastellana = mustGet(partnersByRif, "J-40567890-9", "partner");
  const cusPlaza = mustGet(partnersByRif, "J-50192837-1", "partner");

  // 5. Seed Purchase Orders & Goods Receipts (opening stock across all products, USD & VES, blended WAC)
  const existingPosRes = await listPurchaseOrders(db);
  const existingPos = existingPosRes.ok ? existingPosRes.value : [];

  const po1 = await ensurePurchaseOrder(
    db,
    existingPos,
    {
      notes: "Reposición inicial de granos y aceite — lote Caracas",
      supplierId: supAndinos.id,
      currency: "USD",
      documentDate: addDaysToIsoDate(today, -8),
      shouldIssue: true,
      lines: [
        { productId: har.id, quantityMilli: 120_000, unitCostMinor: 95 },
        { productId: arr.id, quantityMilli: 85_500, unitCostMinor: 110 },
        { productId: ace.id, quantityMilli: 60_000, unitCostMinor: 240 },
      ],
    },
    today,
  );

  const po2 = await ensurePurchaseOrder(
    db,
    existingPos,
    {
      notes: "Compra mayorista de café, refrescos y detergente",
      supplierId: dualCentral.id,
      currency: "USD",
      documentDate: addDaysToIsoDate(today, -6),
      shouldIssue: true,
      lines: [
        { productId: caf.id, quantityMilli: 50_000, unitCostMinor: 420 },
        { productId: ref.id, quantityMilli: 40_000, unitCostMinor: 850 },
        { productId: det.id, quantityMilli: 25_000, unitCostMinor: 2100 },
      ],
    },
    today,
  );

  const po3 = await ensurePurchaseOrder(
    db,
    existingPos,
    {
      notes: "Pedido en bolívares de azúcar, queso blanco y refuerzo de harina",
      supplierId: supLacteos.id,
      currency: "VES",
      documentDate: addDaysToIsoDate(today, -4),
      shouldIssue: true,
      lines: [
        { productId: azu.id, quantityMilli: 30_000, unitCostMinor: 72_000 },
        { productId: que.id, quantityMilli: 45_250, unitCostMinor: 21_000 },
        { productId: har.id, quantityMilli: 80_000, unitCostMinor: 4_100 },
      ],
    },
    today,
  );

  // Issued PO awaiting goods receipt
  await ensurePurchaseOrder(
    db,
    existingPos,
    {
      notes: "Reposición programada de café y aceite — entrega en almacén",
      supplierId: supAndinos.id,
      currency: "USD",
      documentDate: addDaysToIsoDate(today, -1),
      shouldIssue: true,
      lines: [
        { productId: caf.id, quantityMilli: 30_000, unitCostMinor: 435 },
        { productId: ace.id, quantityMilli: 25_000, unitCostMinor: 245 },
      ],
    },
    today,
  );

  // Draft PO for inspection/editing
  await ensurePurchaseOrder(
    db,
    existingPos,
    {
      notes: "Borrador de reposición mensual de azúcar",
      supplierId: supLacteos.id,
      currency: "VES",
      documentDate: today,
      shouldIssue: false,
      lines: [{ productId: azu.id, quantityMilli: 15_000, unitCostMinor: 73_500 }],
    },
    today,
  );

  const existingGrsRes = await listGoodsReceipts(db);
  const existingGrs = existingGrsRes.ok ? existingGrsRes.value : [];

  const gr1 = await ensureGoodsReceipt(
    db,
    existingGrs,
    po1,
    {
      documentDate: addDaysToIsoDate(today, -8),
      supplierInvoiceNumber: "FAC-AND-00142",
      controlNumber: "00-014820",
      notes: "Recepción completa verificada en almacén central",
      shouldIssue: true,
    },
    today,
  );

  const gr2 = await ensureGoodsReceipt(
    db,
    existingGrs,
    po2,
    {
      documentDate: addDaysToIsoDate(today, -6),
      supplierInvoiceNumber: "FAC-DCV-00891",
      controlNumber: "00-052910",
      notes: "Recepción parcial de refrescos (38 cajas de 40 ordenadas)",
      shouldIssue: true,
      lineOverrides: {
        "REF-006": { receivedQuantityMilli: 38_000 },
      },
    },
    today,
  );

  const gr3 = await ensureGoodsReceipt(
    db,
    existingGrs,
    po3,
    {
      documentDate: addDaysToIsoDate(today, -4),
      supplierInvoiceNumber: "FAC-LGL-00315",
      controlNumber: "00-009412",
      notes: "Entrada de mercancía en VES con conversión a USD al costo promedio",
      shouldIssue: true,
    },
    today,
  );

  // 6. Seed Sales Orders & Invoices (USD mixed-IVA + VES + open USD + issued awaiting invoice + draft)
  const existingSosRes = await listSalesOrders(db);
  const existingSos = existingSosRes.ok ? existingSosRes.value : [];

  const so1 = await ensureSalesOrder(
    db,
    existingSos,
    {
      notes: "Despacho semanal sucursal Chacao — mezcla de alícuotas",
      customerId: cusAvila.id,
      documentDate: addDaysToIsoDate(today, -4),
      shouldIssue: true,
      lines: [
        { productId: har.id, quantityMilli: 40_000, unitPriceUsdMinor: 145 },
        { productId: caf.id, quantityMilli: 15_000, unitPriceUsdMinor: 650 },
        { productId: azu.id, quantityMilli: 8_000, unitPriceUsdMinor: 2450 },
      ],
    },
    today,
  );

  const so2 = await ensureSalesOrder(
    db,
    existingSos,
    {
      notes: "Pedido en bolívares bodegón La Castellana",
      customerId: cusCastellana.id,
      documentDate: addDaysToIsoDate(today, -2),
      shouldIssue: true,
      lines: [
        { productId: ref.id, quantityMilli: 12_000, unitPriceUsdMinor: 1180 },
        { productId: que.id, quantityMilli: 12_500, unitPriceUsdMinor: 780 },
        { productId: ace.id, quantityMilli: 15_500, unitPriceUsdMinor: 320 },
      ],
    },
    today,
  );

  const so3 = await ensureSalesOrder(
    db,
    existingSos,
    {
      notes: "Reposición limpieza y granos Las Mercedes",
      customerId: cusPlaza.id,
      documentDate: addDaysToIsoDate(today, -1),
      shouldIssue: true,
      lines: [
        { productId: det.id, quantityMilli: 10_000, unitPriceUsdMinor: 2800 },
        { productId: arr.id, quantityMilli: 25_000, unitPriceUsdMinor: 160 },
      ],
    },
    today,
  );

  // Issued SO ready to be invoiced
  await ensureSalesOrder(
    db,
    existingSos,
    {
      notes: "Pedido intercompañía Valencia pendiente de facturación",
      customerId: dualCentral.id,
      documentDate: today,
      shouldIssue: true,
      lines: [
        { productId: caf.id, quantityMilli: 5_000, unitPriceUsdMinor: 640 },
        { productId: har.id, quantityMilli: 20_000, unitPriceUsdMinor: 145 },
      ],
    },
    today,
  );

  // Draft SO
  await ensureSalesOrder(
    db,
    existingSos,
    {
      notes: "Borrador de pedido para revisión de precios",
      customerId: cusCastellana.id,
      documentDate: today,
      shouldIssue: false,
      lines: [{ productId: ref.id, quantityMilli: 5_000, unitPriceUsdMinor: 1180 }],
    },
    today,
  );

  const existingInvoicesRes = await listInvoices(db);
  const existingInvoices = existingInvoicesRes.ok ? existingInvoicesRes.value : [];

  const inv1 = await ensureInvoice(
    db,
    existingInvoices,
    so1,
    {
      currency: "USD",
      documentDate: addDaysToIsoDate(today, -4),
      notes: "Factura en USD con equivalente en Bs. a tasa BCV congelada",
      shouldIssue: true,
    },
    today,
  );

  const inv2 = await ensureInvoice(
    db,
    existingInvoices,
    so2,
    {
      currency: "VES",
      documentDate: addDaysToIsoDate(today, -2),
      notes: "Facturación en bolívares con precios convertidos a tasa BCV",
      shouldIssue: true,
    },
    today,
  );

  const inv3 = await ensureInvoice(
    db,
    existingInvoices,
    so3,
    {
      currency: "USD",
      documentDate: addDaysToIsoDate(today, -1),
      notes: "Crédito comercial 7 días — saldo pendiente en USD",
      shouldIssue: true,
    },
    today,
  );

  // 7. Seed Customer Receipts (with IGTF 3% on USD, 0% on VES) & Supplier Payments
  const existingReceiptsRes = await listReceipts(db);
  const existingReceipts = existingReceiptsRes.ok ? existingReceiptsRes.value : [];

  // Full USD receipt settling Invoice 1 (charges 3% IGTF on top)
  await ensureReceipt(
    db,
    existingReceipts,
    {
      invoiceId: inv1.id,
      documentDate: addDaysToIsoDate(today, -2),
      currency: "USD",
      amountMinor: Number(inv1.totalMinor),
      notes: "Transferencia Zelle #Z-88412 (cancelación total)",
      shouldIssue: true,
    },
    today,
  );

  // Partial VES receipt against Invoice 2 (zero IGTF, leaves open VES balance)
  await ensureReceipt(
    db,
    existingReceipts,
    {
      invoiceId: inv2.id,
      documentDate: addDaysToIsoDate(today, -1),
      currency: "VES",
      amountMinor: 500_000,
      notes: "Pago móvil Banesco ref. 00419283 (abono parcial)",
      shouldIssue: true,
    },
    today,
  );

  // Partial USD receipt against Invoice 3 (charges 3% IGTF = $4.50, leaves open USD balance)
  await ensureReceipt(
    db,
    existingReceipts,
    {
      invoiceId: inv3.id,
      documentDate: today,
      currency: "USD",
      amountMinor: 15_000,
      notes: "Efectivo divisas taquilla (abono parcial con IGTF)",
      shouldIssue: true,
    },
    today,
  );

  const existingPaymentsRes = await listPayments(db);
  const existingPayments = existingPaymentsRes.ok ? existingPaymentsRes.value : [];

  // Full USD supplier payment settling GR 1
  await ensurePayment(
    db,
    existingPayments,
    {
      goodsReceiptId: gr1.id,
      documentDate: addDaysToIsoDate(today, -6),
      currency: "USD",
      amountMinor: Number(gr1.totalMinor),
      notes: "Transferencia USD proveedor #TX-5510 (cancelación total)",
      shouldIssue: true,
    },
    today,
  );

  // Partial USD supplier payment against GR 2 (leaves open USD payable)
  await ensurePayment(
    db,
    existingPayments,
    {
      goodsReceiptId: gr2.id,
      documentDate: addDaysToIsoDate(today, -2),
      currency: "USD",
      amountMinor: 50_000,
      notes: "Abono transferencia USD #TX-5604",
      shouldIssue: true,
    },
    today,
  );

  // Partial VES supplier payment against GR 3 (leaves open VES payable)
  await ensurePayment(
    db,
    existingPayments,
    {
      goodsReceiptId: gr3.id,
      documentDate: addDaysToIsoDate(today, -1),
      currency: "VES",
      amountMinor: 1_500_000,
      notes: "Transferencia Banco Mercantil ref. 772910",
      shouldIssue: true,
    },
    today,
  );
}

const isMain = process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1];
if (isMain) {
  const { db, pool } = createDb();
  seedDatabase(db)
    .then(() => {
      console.log("Seed completed successfully.");
    })
    .catch((error: unknown) => {
      console.error("Seed failed:", error);
      process.exit(1);
    })
    .finally(() => {
      void pool.end();
    });
}
