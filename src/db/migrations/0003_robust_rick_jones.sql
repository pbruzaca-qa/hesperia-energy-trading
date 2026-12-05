CREATE TYPE "public"."account_type" AS ENUM('ASSET', 'LIABILITY', 'EQUITY', 'REVENUE', 'EXPENSE');--> statement-breakpoint
CREATE TYPE "public"."invoice_direction" AS ENUM('AR', 'AP');--> statement-breakpoint
CREATE TYPE "public"."invoice_status" AS ENUM('DRAFT', 'ISSUED', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."normal_balance" AS ENUM('DEBIT', 'CREDIT');--> statement-breakpoint
CREATE TYPE "public"."payment_direction" AS ENUM('INBOUND', 'OUTBOUND');--> statement-breakpoint
CREATE TYPE "public"."payment_status" AS ENUM('POSTED', 'REVERSED');--> statement-breakpoint
CREATE TYPE "public"."settlement_status" AS ENUM('DRAFT', 'FINALIZED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "budgets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"cost_center_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"fiscal_year" integer NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"allocated_minor" bigint NOT NULL,
	"committed_minor" bigint DEFAULT 0 NOT NULL,
	"actual_minor" bigint DEFAULT 0 NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_budgets_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_budgets_non_neg" CHECK ("budgets"."allocated_minor" >= 0 AND "budgets"."committed_minor" >= 0 AND "budgets"."actual_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "chart_of_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"account_type" "account_type" NOT NULL,
	"normal_balance" "normal_balance" NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_coa_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "cost_centers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_cc_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "fx_rates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"base_currency" text NOT NULL,
	"quote_currency" text NOT NULL,
	"rate" numeric(18, 8) NOT NULL,
	"effective_at" timestamp with time zone NOT NULL,
	"source_ref" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_fx_rates_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_fx_rates_pos" CHECK ("fx_rates"."rate" > 0)
);
--> statement-breakpoint
CREATE TABLE "invoices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_number" text NOT NULL,
	"settlement_id" uuid NOT NULL,
	"counterparty_id" uuid NOT NULL,
	"cost_center_id" uuid NOT NULL,
	"direction" "invoice_direction" NOT NULL,
	"original_currency" text NOT NULL,
	"original_amount_minor" bigint NOT NULL,
	"reporting_currency" text DEFAULT 'USD' NOT NULL,
	"fx_rate_applied" numeric(18, 8) DEFAULT '1.00000000' NOT NULL,
	"reporting_amount_minor" bigint NOT NULL,
	"paid_amount_minor" bigint DEFAULT 0 NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "invoice_status" DEFAULT 'DRAFT' NOT NULL,
	"requester_actor_id" uuid NOT NULL,
	"approver_actor_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_invoices_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_invoices_sod" CHECK ("invoices"."approver_actor_id" IS NULL OR "invoices"."approver_actor_id" <> "invoices"."requester_actor_id"),
	CONSTRAINT "chk_invoices_amounts" CHECK ("invoices"."original_amount_minor" > 0 AND "invoices"."reporting_amount_minor" > 0 AND "invoices"."paid_amount_minor" >= 0 AND "invoices"."paid_amount_minor" <= "invoices"."original_amount_minor")
);
--> statement-breakpoint
CREATE TABLE "journal_entries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"entry_number" text NOT NULL,
	"source_entity_type" text NOT NULL,
	"source_entity_id" uuid NOT NULL,
	"description" text NOT NULL,
	"reporting_currency" text DEFAULT 'USD' NOT NULL,
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_je_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "journal_lines" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"journal_entry_id" uuid NOT NULL,
	"account_id" uuid NOT NULL,
	"cost_center_id" uuid NOT NULL,
	"debit_minor" bigint DEFAULT 0 NOT NULL,
	"credit_minor" bigint DEFAULT 0 NOT NULL,
	"original_currency" text NOT NULL,
	"original_amount_minor" bigint NOT NULL,
	"fx_rate_applied" numeric(18, 8) DEFAULT '1.00000000' NOT NULL,
	CONSTRAINT "chk_jl_dc" CHECK ("journal_lines"."debit_minor" >= 0 AND "journal_lines"."credit_minor" >= 0 AND ("journal_lines"."debit_minor" > 0 OR "journal_lines"."credit_minor" > 0) AND NOT ("journal_lines"."debit_minor" > 0 AND "journal_lines"."credit_minor" > 0))
);
--> statement-breakpoint
CREATE TABLE "payments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"payment_number" text NOT NULL,
	"invoice_id" uuid NOT NULL,
	"counterparty_id" uuid NOT NULL,
	"direction" "payment_direction" NOT NULL,
	"currency" text NOT NULL,
	"amount_minor" bigint NOT NULL,
	"fx_rate_applied" numeric(18, 8) DEFAULT '1.00000000' NOT NULL,
	"reporting_amount_minor" bigint NOT NULL,
	"status" "payment_status" DEFAULT 'POSTED' NOT NULL,
	"source_ref" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_payments_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_payments_pos" CHECK ("payments"."amount_minor" > 0 AND "payments"."reporting_amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "settlements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"settlement_number" text NOT NULL,
	"trade_id" uuid NOT NULL,
	"schedule_id" uuid NOT NULL,
	"counterparty_id" uuid NOT NULL,
	"settled_quantity" numeric(18, 4) NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"gross_amount_minor" bigint NOT NULL,
	"adjustment_minor" bigint DEFAULT 0 NOT NULL,
	"net_amount_minor" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" "settlement_status" DEFAULT 'DRAFT' NOT NULL,
	"actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_settlements_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_settlements_vals" CHECK ("settlements"."settled_quantity" > 0 AND "settlements"."unit_price_minor" > 0 AND "settlements"."gross_amount_minor" > 0 AND "settlements"."net_amount_minor" > 0)
);
--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "budgets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "fk_budgets_cc_ws" FOREIGN KEY ("workspace_id","cost_center_id") REFERENCES "public"."cost_centers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "budgets" ADD CONSTRAINT "fk_budgets_acc_ws" FOREIGN KEY ("workspace_id","account_id") REFERENCES "public"."chart_of_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "chart_of_accounts" ADD CONSTRAINT "chart_of_accounts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_centers" ADD CONSTRAINT "cost_centers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "cost_centers" ADD CONSTRAINT "fk_cc_dept_ws" FOREIGN KEY ("workspace_id","department_id") REFERENCES "public"."departments"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fx_rates" ADD CONSTRAINT "fx_rates_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_sett_ws" FOREIGN KEY ("workspace_id","settlement_id") REFERENCES "public"."settlements"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_cp_ws" FOREIGN KEY ("workspace_id","counterparty_id") REFERENCES "public"."counterparties"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_cc_ws" FOREIGN KEY ("workspace_id","cost_center_id") REFERENCES "public"."cost_centers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_req_actor_ws" FOREIGN KEY ("workspace_id","requester_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invoices" ADD CONSTRAINT "fk_invoices_app_actor_ws" FOREIGN KEY ("workspace_id","approver_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "journal_entries_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_entries" ADD CONSTRAINT "fk_je_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "journal_lines_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "fk_jl_je_ws" FOREIGN KEY ("workspace_id","journal_entry_id") REFERENCES "public"."journal_entries"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "fk_jl_acc_ws" FOREIGN KEY ("workspace_id","account_id") REFERENCES "public"."chart_of_accounts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "journal_lines" ADD CONSTRAINT "fk_jl_cc_ws" FOREIGN KEY ("workspace_id","cost_center_id") REFERENCES "public"."cost_centers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "payments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "fk_payments_inv_ws" FOREIGN KEY ("workspace_id","invoice_id") REFERENCES "public"."invoices"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "fk_payments_cp_ws" FOREIGN KEY ("workspace_id","counterparty_id") REFERENCES "public"."counterparties"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "payments" ADD CONSTRAINT "fk_payments_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "settlements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "fk_settlements_trade_ws" FOREIGN KEY ("workspace_id","trade_id") REFERENCES "public"."trades"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "fk_settlements_sched_ws" FOREIGN KEY ("workspace_id","schedule_id") REFERENCES "public"."schedules"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "fk_settlements_cp_ws" FOREIGN KEY ("workspace_id","counterparty_id") REFERENCES "public"."counterparties"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlements" ADD CONSTRAINT "fk_settlements_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_budgets_ws_cc_acc_yr" ON "budgets" USING btree ("workspace_id","cost_center_id","account_id","fiscal_year");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_coa_ws_code" ON "chart_of_accounts" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_cc_ws_code" ON "cost_centers" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_fx_rates_ws_pair" ON "fx_rates" USING btree ("workspace_id","base_currency","quote_currency");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_invoices_ws_num" ON "invoices" USING btree ("workspace_id","invoice_number");--> statement-breakpoint
CREATE INDEX "idx_invoices_ws_status" ON "invoices" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_je_ws_num" ON "journal_entries" USING btree ("workspace_id","entry_number");--> statement-breakpoint
CREATE INDEX "idx_je_ws_source" ON "journal_entries" USING btree ("workspace_id","source_entity_type","source_entity_id");--> statement-breakpoint
CREATE INDEX "idx_jl_ws_je" ON "journal_lines" USING btree ("workspace_id","journal_entry_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_payments_ws_num" ON "payments" USING btree ("workspace_id","payment_number");--> statement-breakpoint
CREATE INDEX "idx_payments_ws_inv" ON "payments" USING btree ("workspace_id","invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_settlements_ws_num" ON "settlements" USING btree ("workspace_id","settlement_number");--> statement-breakpoint
CREATE INDEX "idx_settlements_ws_sched" ON "settlements" USING btree ("workspace_id","schedule_id");