import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";

export type Database = NodePgDatabase;

export type DbExecutor = Database | Parameters<Parameters<Database["transaction"]>[0]>[0];

export function createDb(connectionString?: string): { db: Database; pool: Pool } {
  const url =
    connectionString ??
    process.env.DATABASE_URL ??
    "postgres://cuadre:cuadre@localhost:5433/cuadre";
  const pool = new Pool({ connectionString: url });
  const db = drizzle(pool);
  return { db, pool };
}
