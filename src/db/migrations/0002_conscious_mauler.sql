CREATE TYPE "public"."commodity_type" AS ENUM('OIL', 'GAS', 'POWER');--> statement-breakpoint
CREATE TYPE "public"."contract_status" AS ENUM('DRAFT', 'ACTIVE', 'SUSPENDED', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."pricing_model" AS ENUM('FIXED', 'FLOATING', 'HYBRID');--> statement-breakpoint
CREATE TYPE "public"."schedule_source_type" AS ENUM('OIL_TANK', 'GAS_STREAM', 'POWER_UNIT');--> statement-breakpoint
CREATE TYPE "public"."schedule_status" AS ENUM('SCHEDULED', 'IN_DELIVERY', 'DELIVERED', 'PARTIAL_DEVIATION', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."trade_side" AS ENUM('BUY', 'SELL');--> statement-breakpoint
CREATE TYPE "public"."trade_status" AS ENUM('PENDING_APPROVAL', 'CONFIRMED', 'ALLOCATED', 'DELIVERED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
CREATE TABLE "contracts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"counterparty_id" uuid NOT NULL,
	"contract_number" text NOT NULL,
	"commodity" "commodity_type" NOT NULL,
	"side" "trade_side" NOT NULL,
	"pricing_model" "pricing_model" NOT NULL,
	"fixed_price_minor" bigint,
	"market_index_id" uuid,
	"spread_minor" bigint DEFAULT 0 NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"contracted_quantity" numeric(18, 4) NOT NULL,
	"quantity_unit" text NOT NULL,
	"reference_condition" text NOT NULL,
	"status" "contract_status" DEFAULT 'ACTIVE' NOT NULL,
	"valid_from" timestamp with time zone NOT NULL,
	"valid_to" timestamp with time zone NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_contracts_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_contracts_vals" CHECK ("contracts"."contracted_quantity" > 0 AND "contracts"."valid_to" > "contracts"."valid_from")
);
--> statement-breakpoint
CREATE TABLE "counterparties" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"credit_limit_minor" bigint NOT NULL,
	"credit_exposure_minor" bigint DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_counterparties_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_counterparties_credit" CHECK ("counterparties"."credit_limit_minor" >= 0 AND "counterparties"."credit_exposure_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "market_indices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"commodity" "commodity_type" NOT NULL,
	"unit" text NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"latest_price_minor" bigint NOT NULL,
	"quoted_at" timestamp with time zone NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_market_indices_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_market_indices_price" CHECK ("market_indices"."latest_price_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "schedules" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"trade_id" uuid NOT NULL,
	"schedule_number" text NOT NULL,
	"source_entity_type" "schedule_source_type" NOT NULL,
	"source_entity_id" uuid NOT NULL,
	"scheduled_quantity" numeric(18, 4) NOT NULL,
	"delivered_quantity" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"deviation_quantity" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"quantity_unit" text NOT NULL,
	"delivery_window_start" timestamp with time zone NOT NULL,
	"delivery_window_end" timestamp with time zone NOT NULL,
	"status" "schedule_status" DEFAULT 'SCHEDULED' NOT NULL,
	"power_reservation_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_schedules_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_schedules_vals" CHECK ("schedules"."scheduled_quantity" > 0 AND "schedules"."delivered_quantity" >= 0 AND "schedules"."delivery_window_end" > "schedules"."delivery_window_start")
);
--> statement-breakpoint
CREATE TABLE "trades" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"contract_id" uuid NOT NULL,
	"counterparty_id" uuid NOT NULL,
	"trade_number" text NOT NULL,
	"commodity" "commodity_type" NOT NULL,
	"side" "trade_side" NOT NULL,
	"pricing_model" "pricing_model" NOT NULL,
	"unit_price_minor" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"quantity" numeric(18, 4) NOT NULL,
	"quantity_unit" text NOT NULL,
	"notional_minor" bigint NOT NULL,
	"delivery_window_start" timestamp with time zone NOT NULL,
	"delivery_window_end" timestamp with time zone NOT NULL,
	"status" "trade_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"requester_actor_id" uuid NOT NULL,
	"approver_actor_id" uuid,
	"rejection_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_trades_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_trades_sod" CHECK ("trades"."approver_actor_id" IS NULL OR "trades"."approver_actor_id" <> "trades"."requester_actor_id"),
	CONSTRAINT "chk_trades_vals" CHECK ("trades"."unit_price_minor" > 0 AND "trades"."quantity" > 0 AND "trades"."notional_minor" >= 0 AND "trades"."delivery_window_end" > "trades"."delivery_window_start")
);
--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "contracts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_cp_ws" FOREIGN KEY ("workspace_id","counterparty_id") REFERENCES "public"."counterparties"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contracts" ADD CONSTRAINT "fk_contracts_idx_ws" FOREIGN KEY ("workspace_id","market_index_id") REFERENCES "public"."market_indices"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "counterparties" ADD CONSTRAINT "counterparties_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_indices" ADD CONSTRAINT "market_indices_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "schedules_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "schedules" ADD CONSTRAINT "fk_schedules_trade_ws" FOREIGN KEY ("workspace_id","trade_id") REFERENCES "public"."trades"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "trades_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "fk_trades_contract_ws" FOREIGN KEY ("workspace_id","contract_id") REFERENCES "public"."contracts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "fk_trades_cp_ws" FOREIGN KEY ("workspace_id","counterparty_id") REFERENCES "public"."counterparties"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "fk_trades_req_actor_ws" FOREIGN KEY ("workspace_id","requester_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trades" ADD CONSTRAINT "fk_trades_app_actor_ws" FOREIGN KEY ("workspace_id","approver_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_contracts_ws_num" ON "contracts" USING btree ("workspace_id","contract_number");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_counterparties_ws_code" ON "counterparties" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_market_indices_ws_code" ON "market_indices" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_schedules_ws_num" ON "schedules" USING btree ("workspace_id","schedule_number");--> statement-breakpoint
CREATE INDEX "idx_schedules_ws_trade" ON "schedules" USING btree ("workspace_id","trade_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_trades_ws_num" ON "trades" USING btree ("workspace_id","trade_number");--> statement-breakpoint
CREATE INDEX "idx_trades_ws_status" ON "trades" USING btree ("workspace_id","status");