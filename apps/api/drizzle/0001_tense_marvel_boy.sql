CREATE SCHEMA "exchange_rates";
--> statement-breakpoint
CREATE SCHEMA "inventory";
--> statement-breakpoint
CREATE SCHEMA "partners";
--> statement-breakpoint
CREATE SCHEMA "purchasing";
--> statement-breakpoint
CREATE SEQUENCE "purchasing"."goods_receipt_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "purchasing"."purchase_order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "exchange_rates"."exchange_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"effective_date" date NOT NULL,
	"rate_scaled" bigint NOT NULL,
	"frozen" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "exchange_rates_effective_date_unique" UNIQUE("effective_date")
);
--> statement-breakpoint
CREATE TABLE "inventory"."stock_balances" (
	"product_id" uuid PRIMARY KEY NOT NULL,
	"on_hand_milli" bigint DEFAULT 0 NOT NULL,
	"total_value_usd_minor" bigint DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory"."stock_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"product_id" uuid NOT NULL,
	"movement_date" date NOT NULL,
	"direction" text NOT NULL,
	"quantity_milli" bigint NOT NULL,
	"unit_cost_usd_minor" bigint NOT NULL,
	"total_cost_usd_minor" bigint NOT NULL,
	"balance_quantity_milli" bigint NOT NULL,
	"balance_value_usd_minor" bigint NOT NULL,
	"balance_average_cost_usd_minor" bigint NOT NULL,
	"source_type" text NOT NULL,
	"source_id" uuid NOT NULL,
	"source_reference" varchar(64) NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "partners"."partners" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rif" varchar(12) NOT NULL,
	"legal_name" varchar(160) NOT NULL,
	"is_supplier" boolean DEFAULT false NOT NULL,
	"is_customer" boolean DEFAULT false NOT NULL,
	"address" varchar(240),
	"phone" varchar(40),
	"email" varchar(120),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "partners_rif_unique" UNIQUE("rif")
);
--> statement-breakpoint
CREATE TABLE "purchasing"."goods_receipt_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"goods_receipt_id" uuid NOT NULL,
	"purchase_order_line_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"product_sku" varchar(20) NOT NULL,
	"product_name" varchar(120) NOT NULL,
	"unit_of_measure" text NOT NULL,
	"iva_rate" text NOT NULL,
	"ordered_quantity_milli" bigint NOT NULL,
	"received_quantity_milli" bigint NOT NULL,
	"unit_cost_minor" bigint NOT NULL,
	"line_subtotal_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchasing"."goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_number" varchar(32) NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"purchase_order_number" varchar(32) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_legal_name" varchar(160) NOT NULL,
	"supplier_rif" varchar(12) NOT NULL,
	"currency" text NOT NULL,
	"document_date" date NOT NULL,
	"supplier_invoice_number" varchar(64) NOT NULL,
	"control_number" varchar(64) NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"subtotal_minor" bigint NOT NULL,
	"iva_total_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"outstanding_balance_minor" bigint DEFAULT 0 NOT NULL,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "goods_receipts_receipt_number_unique" UNIQUE("receipt_number"),
	CONSTRAINT "goods_receipts_purchase_order_id_unique" UNIQUE("purchase_order_id")
);
--> statement-breakpoint
CREATE TABLE "purchasing"."purchase_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"product_sku" varchar(20) NOT NULL,
	"product_name" varchar(120) NOT NULL,
	"unit_of_measure" text NOT NULL,
	"iva_rate" text NOT NULL,
	"quantity_milli" bigint NOT NULL,
	"unit_cost_minor" bigint NOT NULL,
	"line_subtotal_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "purchasing"."purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" varchar(32) NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_legal_name" varchar(160) NOT NULL,
	"supplier_rif" varchar(12) NOT NULL,
	"currency" text NOT NULL,
	"document_date" date NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"closed_by_goods_receipt_id" uuid,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"subtotal_minor" bigint NOT NULL,
	"iva_total_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "purchase_orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
ALTER TABLE "purchasing"."goods_receipt_lines" ADD CONSTRAINT "goods_receipt_lines_goods_receipt_id_goods_receipts_id_fk" FOREIGN KEY ("goods_receipt_id") REFERENCES "purchasing"."goods_receipts"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchasing"."goods_receipts" ADD CONSTRAINT "goods_receipts_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "purchasing"."purchase_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchasing"."purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchase_order_id_purchase_orders_id_fk" FOREIGN KEY ("purchase_order_id") REFERENCES "purchasing"."purchase_orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "stock_movements_product_created_idx" ON "inventory"."stock_movements" USING btree ("product_id","created_at");