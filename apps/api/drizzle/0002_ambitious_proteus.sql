CREATE SCHEMA "billing";
--> statement-breakpoint
CREATE SCHEMA "sales";
--> statement-breakpoint
CREATE SEQUENCE "billing"."payment_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "billing"."receipt_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE SEQUENCE "sales"."sales_order_number_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1;--> statement-breakpoint
CREATE TABLE "billing"."payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"payment_number" varchar(32) NOT NULL,
	"goods_receipt_id" uuid NOT NULL,
	"goods_receipt_number" varchar(32) NOT NULL,
	"supplier_invoice_number" varchar(64) NOT NULL,
	"goods_receipt_currency" text NOT NULL,
	"supplier_id" uuid NOT NULL,
	"supplier_legal_name" varchar(160) NOT NULL,
	"supplier_rif" varchar(12) NOT NULL,
	"document_date" date NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"applied_to_document_minor" bigint,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "payments_payment_number_unique" UNIQUE("payment_number")
);
--> statement-breakpoint
CREATE TABLE "billing"."receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"receipt_number" varchar(32) NOT NULL,
	"invoice_id" uuid NOT NULL,
	"invoice_number" varchar(16) NOT NULL,
	"invoice_currency" text NOT NULL,
	"customer_id" uuid NOT NULL,
	"customer_legal_name" varchar(160) NOT NULL,
	"customer_rif" varchar(12) NOT NULL,
	"document_date" date NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"igtf_rate_percent" integer DEFAULT 0 NOT NULL,
	"igtf_amount_minor" bigint NOT NULL,
	"total_charged_minor" bigint NOT NULL,
	"applied_to_document_minor" bigint,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "receipts_receipt_number_unique" UNIQUE("receipt_number")
);
--> statement-breakpoint
CREATE TABLE "sales"."invoice_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_id" uuid NOT NULL,
	"sales_order_line_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"product_sku" varchar(20) NOT NULL,
	"product_name" varchar(120) NOT NULL,
	"unit_of_measure" text NOT NULL,
	"iva_rate" text NOT NULL,
	"quantity_milli" bigint NOT NULL,
	"unit_price_usd_minor" bigint NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"line_subtotal_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales"."invoice_number_counter" (
	"id" integer PRIMARY KEY NOT NULL,
	"last_number" bigint DEFAULT 0 NOT NULL,
	CONSTRAINT "invoice_number_counter_singleton" CHECK ("sales"."invoice_number_counter"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "sales"."invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invoice_number" varchar(16),
	"sales_order_id" uuid NOT NULL,
	"sales_order_number" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"customer_legal_name" varchar(160) NOT NULL,
	"customer_rif" varchar(12) NOT NULL,
	"customer_address" text,
	"company_legal_name" varchar(160) NOT NULL,
	"company_rif" varchar(16) NOT NULL,
	"company_address" text NOT NULL,
	"currency" text NOT NULL,
	"document_date" date NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"subtotal_minor" bigint NOT NULL,
	"base_general_minor" bigint NOT NULL,
	"iva_general_minor" bigint NOT NULL,
	"base_reduced_minor" bigint NOT NULL,
	"iva_reduced_minor" bigint NOT NULL,
	"base_exempt_minor" bigint NOT NULL,
	"iva_total_minor" bigint NOT NULL,
	"total_minor" bigint NOT NULL,
	"ves_equivalent_subtotal_minor" bigint,
	"ves_equivalent_iva_total_minor" bigint,
	"ves_equivalent_total_minor" bigint,
	"outstanding_balance_minor" bigint DEFAULT 0 NOT NULL,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invoices_invoice_number_unique" UNIQUE("invoice_number"),
	CONSTRAINT "invoices_sales_order_id_unique" UNIQUE("sales_order_id")
);
--> statement-breakpoint
CREATE TABLE "sales"."sales_order_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"sales_order_id" uuid NOT NULL,
	"line_number" integer NOT NULL,
	"product_id" uuid NOT NULL,
	"product_sku" varchar(20) NOT NULL,
	"product_name" varchar(120) NOT NULL,
	"unit_of_measure" text NOT NULL,
	"iva_rate" text NOT NULL,
	"quantity_milli" bigint NOT NULL,
	"unit_price_usd_minor" bigint NOT NULL,
	"line_subtotal_usd_minor" bigint NOT NULL
);
--> statement-breakpoint
CREATE TABLE "sales"."sales_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"order_number" varchar(32) NOT NULL,
	"customer_id" uuid NOT NULL,
	"customer_legal_name" varchar(160) NOT NULL,
	"customer_rif" varchar(12) NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"document_date" date NOT NULL,
	"status" text DEFAULT 'DRAFT' NOT NULL,
	"invoiced_by_invoice_id" uuid,
	"exchange_rate_id" uuid,
	"frozen_rate_scaled" bigint,
	"frozen_rate_date" date,
	"subtotal_usd_minor" bigint NOT NULL,
	"base_general_usd_minor" bigint NOT NULL,
	"iva_general_usd_minor" bigint NOT NULL,
	"base_reduced_usd_minor" bigint NOT NULL,
	"iva_reduced_usd_minor" bigint NOT NULL,
	"base_exempt_usd_minor" bigint NOT NULL,
	"iva_total_usd_minor" bigint NOT NULL,
	"total_usd_minor" bigint NOT NULL,
	"notes" text,
	"issued_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "sales_orders_order_number_unique" UNIQUE("order_number")
);
--> statement-breakpoint
ALTER TABLE "sales"."invoice_lines" ADD CONSTRAINT "invoice_lines_invoice_id_invoices_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "sales"."invoices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales"."invoices" ADD CONSTRAINT "invoices_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "sales"."sales_orders"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sales"."sales_order_lines" ADD CONSTRAINT "sales_order_lines_sales_order_id_sales_orders_id_fk" FOREIGN KEY ("sales_order_id") REFERENCES "sales"."sales_orders"("id") ON DELETE cascade ON UPDATE no action;