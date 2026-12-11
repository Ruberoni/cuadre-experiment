import { defineConfig } from "drizzle-kit";

export default defineConfig({
  dialect: "postgresql",
  schema: ["./src/auth/auth.table.ts", "./src/modules/**/infrastructure/*.table.ts"],
  out: "./drizzle",
  schemaFilter: [
    "public",
    "catalog",
    "exchange_rates",
    "partners",
    "inventory",
    "purchasing",
    "sales",
    "billing",
  ],
  dbCredentials: {
    url: process.env.DATABASE_URL ?? "postgres://cuadre:cuadre@localhost:5433/cuadre",
  },
});
