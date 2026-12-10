import { boolean, pgSchema, timestamp, uuid, varchar } from "drizzle-orm/pg-core";

export const partnersSchema = pgSchema("partners");

export const partnersTable = partnersSchema.table("partners", {
  id: uuid("id").defaultRandom().primaryKey(),
  rif: varchar("rif", { length: 12 }).notNull().unique(),
  legalName: varchar("legal_name", { length: 160 }).notNull(),
  isSupplier: boolean("is_supplier").notNull().default(false),
  isCustomer: boolean("is_customer").notNull().default(false),
  address: varchar("address", { length: 240 }),
  phone: varchar("phone", { length: 40 }),
  email: varchar("email", { length: 120 }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export type PartnerRow = typeof partnersTable.$inferSelect;
