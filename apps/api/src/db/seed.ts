import { fileURLToPath } from "node:url";
import type { Role } from "@cuadre/contracts";
import { addDaysToIsoDate, todayVenezuelaIsoDate } from "@cuadre/shared-kernel";
import { eq } from "drizzle-orm";
import { user as userTable } from "../auth/auth.table.ts";
import { createAuth } from "../auth/auth.ts";
import { createCatalogProduct, type ProductInput } from "../modules/catalog/index.ts";
import {
  type RecordExchangeRateInput,
  recordBcvExchangeRate,
} from "../modules/exchange-rates/index.ts";
import { createMasterPartner, type PartnerInput } from "../modules/partners/index.ts";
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
];

export async function seedDatabase(db: Database): Promise<void> {
  const auth = createAuth(db);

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

  for (const product of SEED_PRODUCTS) {
    const result = await createCatalogProduct(db, product);
    if (!result.ok && result.error !== "DUPLICATE_SKU") {
      throw new Error(`Failed to seed product ${product.sku}: ${result.error}`);
    }
  }

  const today = todayVenezuelaIsoDate();
  const seedRates: readonly RecordExchangeRateInput[] = [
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

  for (const partner of SEED_PARTNERS) {
    const result = await createMasterPartner(db, partner);
    if (!result.ok && result.error !== "DUPLICATE_RIF") {
      throw new Error(`Failed to seed partner ${partner.rif}: ${result.error}`);
    }
  }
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
