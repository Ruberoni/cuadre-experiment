import { sql } from "drizzle-orm";
import { Client } from "pg";
import type { createApp } from "../app.ts";
import { createDb, type Database } from "../db/client.ts";
import { runMigrations } from "../db/migrate.ts";
import { DEMO_PASSWORD, seedDatabase } from "../db/seed.ts";

export function getTestDatabaseUrl(): string {
  return process.env.TEST_DATABASE_URL ?? "postgres://cuadre:cuadre@localhost:5433/cuadre_test";
}

export async function ensureDatabaseExists(databaseUrl: string): Promise<void> {
  const parsed = new URL(databaseUrl);
  const dbName = parsed.pathname.replace(/^\//, "");
  const adminUrl = new URL(databaseUrl);
  adminUrl.pathname = "/postgres";

  const client = new Client({ connectionString: adminUrl.toString() });
  await client.connect();
  try {
    const res = await client.query("SELECT 1 FROM pg_database WHERE datname = $1", [dbName]);
    if (res.rowCount === 0) {
      await client.query(`CREATE DATABASE "${dbName.replaceAll('"', '""')}"`);
    }
  } finally {
    await client.end();
  }
}

export async function setupTestDb(): Promise<{
  db: Database;
  close: () => Promise<void>;
  resetCatalog: () => Promise<void>;
}> {
  const url = getTestDatabaseUrl();
  await ensureDatabaseExists(url);
  await runMigrations(url);
  const { db, pool } = createDb(url);
  await seedDatabase(db);

  return {
    db,
    async resetCatalog() {
      await db.execute(sql`TRUNCATE TABLE catalog.products RESTART IDENTITY CASCADE`);
    },
    async close() {
      await pool.end();
    },
  };
}

export async function signInAs(
  app: ReturnType<typeof createApp>,
  email: string,
  password = DEMO_PASSWORD,
): Promise<string> {
  const res = await app.request("/api/auth/sign-in/email", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });

  if (res.status !== 200) {
    throw new Error(`Sign-in failed for ${email}: status ${res.status}`);
  }

  const rawCookies = res.headers.getSetCookie();
  const cookieHeader = rawCookies.map((c) => c.split(";")[0]).join("; ");
  if (!cookieHeader) {
    throw new Error(`No session cookie returned for ${email}`);
  }
  return cookieHeader;
}
