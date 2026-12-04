CREATE TYPE "public"."inspection_rating" AS ENUM('GOOD', 'FAIR', 'POOR', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."oil_api_class" AS ENUM('LIGHT', 'MEDIUM', 'HEAVY', 'EXTRA_HEAVY');--> statement-breakpoint
CREATE TYPE "public"."oil_movement_type" AS ENUM('RECEIPT', 'PRODUCTION', 'DELIVERY', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."oil_temp_ref" AS ENUM('15C', '60F');--> statement-breakpoint
CREATE TYPE "public"."oil_volume_unit" AS ENUM('bbl', 'm3');--> statement-breakpoint
CREATE TYPE "public"."gas_movement_type" AS ENUM('PRODUCTION', 'RECEIPT', 'DELIVERY', 'ADJUSTMENT');--> statement-breakpoint
CREATE TYPE "public"."power_reservation_status" AS ENUM('ACTIVE', 'RELEASED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."power_technology_type" AS ENUM('THERMAL_GAS', 'THERMAL_OIL', 'HYDRO', 'WIND', 'SOLAR');--> statement-breakpoint
CREATE TABLE "inspections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"inspector_actor_id" uuid NOT NULL,
	"rating" "inspection_rating" NOT NULL,
	"findings" text NOT NULL,
	"evidence_ref" text,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "preventive_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"interval_days" integer NOT NULL,
	"next_due_at" timestamp with time zone NOT NULL,
	"last_executed_at" timestamp with time zone,
	"default_priority" "asset_criticality" DEFAULT 'MEDIUM' NOT NULL,
	"capacity_impact_pct" numeric(7, 4) DEFAULT '15.0000' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_prev_plans_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_prev_plans_interval" CHECK ("preventive_plans"."interval_days" > 0),
	CONSTRAINT "chk_prev_plans_cap_pct" CHECK ("preventive_plans"."capacity_impact_pct" >= 0 AND "preventive_plans"."capacity_impact_pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "oil_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"oil_tank_id" uuid NOT NULL,
	"movement_type" "oil_movement_type" NOT NULL,
	"observed_volume" numeric(18, 4) NOT NULL,
	"observed_unit" "oil_volume_unit" NOT NULL,
	"observed_temp_c" numeric(6, 2) NOT NULL,
	"api_gravity" numeric(6, 2) NOT NULL,
	"density_kg_m3" numeric(8, 3) NOT NULL,
	"vcf_factor" numeric(10, 6) NOT NULL,
	"volume_15c_bbl" numeric(18, 4) NOT NULL,
	"volume_60f_bbl" numeric(18, 4) NOT NULL,
	"source_ref" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_oil_mov_pos" CHECK ("oil_movements"."observed_volume" > 0 AND "oil_movements"."vcf_factor" > 0 AND "oil_movements"."volume_15c_bbl" > 0 AND "oil_movements"."volume_60f_bbl" > 0)
);
--> statement-breakpoint
CREATE TABLE "oil_tanks" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"reference_temp" "oil_temp_ref" DEFAULT '15C' NOT NULL,
	"capacity_bbl" numeric(18, 4) NOT NULL,
	"physical_volume_bbl" numeric(18, 4) NOT NULL,
	"reserved_volume_bbl" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"api_gravity" numeric(6, 2) NOT NULL,
	"density_kg_m3" numeric(8, 3) NOT NULL,
	"api_classification" "oil_api_class" NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_oil_tanks_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_oil_tanks_vol" CHECK ("oil_tanks"."capacity_bbl" > 0 AND "oil_tanks"."physical_volume_bbl" >= 0 AND "oil_tanks"."physical_volume_bbl" <= "oil_tanks"."capacity_bbl" AND "oil_tanks"."reserved_volume_bbl" >= 0 AND "oil_tanks"."reserved_volume_bbl" <= "oil_tanks"."physical_volume_bbl")
);
--> statement-breakpoint
CREATE TABLE "gas_movements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"gas_stream_id" uuid NOT NULL,
	"movement_type" "gas_movement_type" NOT NULL,
	"volume_sm3" numeric(18, 4) NOT NULL,
	"pcs_hhv_mj_per_sm3" numeric(10, 4) NOT NULL,
	"energy_mj" numeric(20, 4) NOT NULL,
	"energy_mmbtu" numeric(18, 6) NOT NULL,
	"source_ref" text NOT NULL,
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_gas_mov_pos" CHECK ("gas_movements"."volume_sm3" > 0 AND "gas_movements"."pcs_hhv_mj_per_sm3" > 0 AND "gas_movements"."energy_mj" > 0 AND "gas_movements"."energy_mmbtu" > 0)
);
--> statement-breakpoint
CREATE TABLE "gas_streams" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"reference_temp_c" numeric(6, 2) DEFAULT '15.00' NOT NULL,
	"reference_pressure_kpa" numeric(8, 3) DEFAULT '101.325' NOT NULL,
	"moisture_state" text DEFAULT 'DRY' NOT NULL,
	"pcs_hhv_mj_per_sm3" numeric(10, 4) NOT NULL,
	"composition_json" jsonb NOT NULL,
	"physical_volume_sm3" numeric(18, 4) NOT NULL,
	"reserved_volume_sm3" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_gas_streams_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_gas_streams_vol" CHECK ("gas_streams"."physical_volume_sm3" >= 0 AND "gas_streams"."reserved_volume_sm3" >= 0 AND "gas_streams"."reserved_volume_sm3" <= "gas_streams"."physical_volume_sm3" AND "gas_streams"."pcs_hhv_mj_per_sm3" > 0)
);
--> statement-breakpoint
CREATE TABLE "power_capacity_reservations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"power_unit_id" uuid NOT NULL,
	"reference_code" text NOT NULL,
	"reserved_mw" numeric(12, 4) NOT NULL,
	"reserved_mwh" numeric(18, 4) NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"window_end" timestamp with time zone NOT NULL,
	"status" "power_reservation_status" DEFAULT 'ACTIVE' NOT NULL,
	"actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_power_res_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_power_res_vals" CHECK ("power_capacity_reservations"."reserved_mw" > 0 AND "power_capacity_reservations"."reserved_mwh" > 0 AND "power_capacity_reservations"."window_end" > "power_capacity_reservations"."window_start")
);
--> statement-breakpoint
CREATE TABLE "power_generation_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"power_unit_id" uuid NOT NULL,
	"period_start" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone NOT NULL,
	"operating_hours" numeric(10, 4) NOT NULL,
	"energy_generated_mwh" numeric(18, 4) NOT NULL,
	"thermal_input_mwh" numeric(18, 4),
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_power_gen_vals" CHECK ("power_generation_records"."operating_hours" > 0 AND "power_generation_records"."energy_generated_mwh" >= 0 AND ("power_generation_records"."thermal_input_mwh" IS NULL OR "power_generation_records"."thermal_input_mwh" > 0) AND "power_generation_records"."period_end" > "power_generation_records"."period_start")
);
--> statement-breakpoint
CREATE TABLE "power_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"primary_asset_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"technology_type" "power_technology_type" NOT NULL,
	"installed_capacity_mw" numeric(12, 4) NOT NULL,
	"available_capacity_mw" numeric(12, 4) NOT NULL,
	"current_output_mw" numeric(12, 4) DEFAULT '0.0000' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_power_units_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_power_units_cap" CHECK ("power_units"."installed_capacity_mw" > 0 AND "power_units"."available_capacity_mw" >= 0 AND "power_units"."available_capacity_mw" <= "power_units"."installed_capacity_mw" AND "power_units"."current_output_mw" >= 0 AND "power_units"."current_output_mw" <= "power_units"."available_capacity_mw")
);
--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "inspections_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "fk_insp_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "fk_insp_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inspections" ADD CONSTRAINT "fk_insp_actor_ws" FOREIGN KEY ("workspace_id","inspector_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preventive_plans" ADD CONSTRAINT "preventive_plans_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preventive_plans" ADD CONSTRAINT "fk_prev_plans_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "preventive_plans" ADD CONSTRAINT "fk_prev_plans_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_movements" ADD CONSTRAINT "oil_movements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_movements" ADD CONSTRAINT "fk_oil_mov_tank_ws" FOREIGN KEY ("workspace_id","oil_tank_id") REFERENCES "public"."oil_tanks"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_movements" ADD CONSTRAINT "fk_oil_mov_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_tanks" ADD CONSTRAINT "oil_tanks_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_tanks" ADD CONSTRAINT "fk_oil_tanks_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gas_movements" ADD CONSTRAINT "gas_movements_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gas_movements" ADD CONSTRAINT "fk_gas_mov_stream_ws" FOREIGN KEY ("workspace_id","gas_stream_id") REFERENCES "public"."gas_streams"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gas_movements" ADD CONSTRAINT "fk_gas_mov_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gas_streams" ADD CONSTRAINT "gas_streams_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "gas_streams" ADD CONSTRAINT "fk_gas_streams_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_capacity_reservations" ADD CONSTRAINT "power_capacity_reservations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_capacity_reservations" ADD CONSTRAINT "fk_power_res_unit_ws" FOREIGN KEY ("workspace_id","power_unit_id") REFERENCES "public"."power_units"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_capacity_reservations" ADD CONSTRAINT "fk_power_res_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_generation_records" ADD CONSTRAINT "power_generation_records_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_generation_records" ADD CONSTRAINT "fk_power_gen_unit_ws" FOREIGN KEY ("workspace_id","power_unit_id") REFERENCES "public"."power_units"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_generation_records" ADD CONSTRAINT "fk_power_gen_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_units" ADD CONSTRAINT "power_units_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_units" ADD CONSTRAINT "fk_power_units_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "power_units" ADD CONSTRAINT "fk_power_units_asset_ws" FOREIGN KEY ("workspace_id","primary_asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_inspections_ws_asset_sim" ON "inspections" USING btree ("workspace_id","asset_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_prev_plans_ws_code" ON "preventive_plans" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE INDEX "idx_prev_plans_ws_due" ON "preventive_plans" USING btree ("workspace_id","is_active","next_due_at");--> statement-breakpoint
CREATE INDEX "idx_oil_mov_ws_tank_sim" ON "oil_movements" USING btree ("workspace_id","oil_tank_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_oil_tanks_ws_code" ON "oil_tanks" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE INDEX "idx_gas_mov_ws_stream_sim" ON "gas_movements" USING btree ("workspace_id","gas_stream_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gas_streams_ws_code" ON "gas_streams" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_power_res_ws_code" ON "power_capacity_reservations" USING btree ("workspace_id","reference_code");--> statement-breakpoint
CREATE INDEX "idx_power_res_ws_unit_win" ON "power_capacity_reservations" USING btree ("workspace_id","power_unit_id","status","window_start","window_end");--> statement-breakpoint
CREATE INDEX "idx_power_gen_ws_unit_sim" ON "power_generation_records" USING btree ("workspace_id","power_unit_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_power_units_ws_code" ON "power_units" USING btree ("workspace_id","code");