CREATE TYPE "public"."audit_event_category" AS ENUM('BUSINESS', 'TECHNICAL', 'UNEXPECTED_FAULT', 'QA_INJECTED_FAULT');--> statement-breakpoint
CREATE TYPE "public"."audit_outcome" AS ENUM('SUCCESS', 'REJECTED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."temporal_event_status" AS ENUM('PENDING', 'PROCESSED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."asset_criticality" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."asset_operational_status" AS ENUM('OPERATIONAL', 'DEGRADED', 'OUT_OF_SERVICE');--> statement-breakpoint
CREATE TYPE "public"."availability_kind" AS ENUM('PLANNED', 'UNPLANNED');--> statement-breakpoint
CREATE TYPE "public"."scada_alarm_state" AS ENUM('ACTIVE_UNACK', 'ACTIVE_ACK', 'RTN_UNACK', 'NORMAL');--> statement-breakpoint
CREATE TYPE "public"."telemetry_quality" AS ENUM('NORMAL', 'ABNORMAL', 'ABSENT', 'DEGRADED', 'INVALID');--> statement-breakpoint
CREATE TYPE "public"."work_order_status" AS ENUM('DRAFT', 'PENDING_APPROVAL', 'APPROVED', 'IN_EXECUTION', 'COMPLETED', 'REJECTED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."work_order_type" AS ENUM('CORRECTIVE', 'PREVENTIVE');--> statement-breakpoint
CREATE TABLE "actors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"department_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"employee_code" text NOT NULL,
	"display_name" text NOT NULL,
	"job_title" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_actors_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"seq" serial NOT NULL,
	"workspace_id" uuid NOT NULL,
	"reset_epoch" integer NOT NULL,
	"session_id" uuid,
	"actor_id" uuid,
	"correlation_id" text NOT NULL,
	"event_category" "audit_event_category" NOT NULL,
	"action" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" text,
	"before_state" jsonb,
	"after_state" jsonb,
	"outcome" "audit_outcome" NOT NULL,
	"reason" text,
	"qa_injected_fault" boolean DEFAULT false NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "departments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_depts_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "idempotency_records" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"idempotency_key" text NOT NULL,
	"route" text NOT NULL,
	"request_hash" text NOT NULL,
	"response_status" integer NOT NULL,
	"response_body" jsonb NOT NULL,
	"qa_idempotency_bypassed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qa_executions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"scenario" text NOT NULL,
	"execution_mode" text NOT NULL,
	"step" text NOT NULL,
	"outcome" text NOT NULL,
	"defect_type" text,
	"severity" text,
	"oracle_result" text,
	"evidence" jsonb,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "qa_fault_configs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"inject_http_status" integer,
	"target_route_pattern" text,
	"bypass_client_validation" boolean DEFAULT false NOT NULL,
	"disable_idempotency" boolean DEFAULT false NOT NULL,
	"stale_balance_simulation" boolean DEFAULT false NOT NULL,
	"updated_by_session_id" uuid,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_qa_fault_http_status" CHECK ("qa_fault_configs"."inject_http_status" IS NULL OR "qa_fault_configs"."inject_http_status" IN (429, 500, 504))
);
--> statement-breakpoint
CREATE TABLE "role_permissions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"role_id" uuid NOT NULL,
	"permission_code" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "roles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"approval_limit_minor" bigint DEFAULT 0 NOT NULL,
	"max_criticality_level" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_roles_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"active_actor_id" uuid NOT NULL,
	"token_hash" text NOT NULL,
	"is_qa_automation" boolean DEFAULT false NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspace_temporal_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"event_type" text NOT NULL,
	"entity_type" text NOT NULL,
	"entity_id" uuid NOT NULL,
	"payload" jsonb NOT NULL,
	"status" "temporal_event_status" DEFAULT 'PENDING' NOT NULL,
	"failure_reason" text,
	"simulated_at" timestamp with time zone NOT NULL,
	"processed_at" timestamp with time zone,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "workspaces" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_key" text NOT NULL,
	"reset_epoch" integer DEFAULT 1 NOT NULL,
	"simulated_now" timestamp with time zone DEFAULT now() NOT NULL,
	"exploratory_mode_enabled" boolean DEFAULT false NOT NULL,
	"exploratory_seed" text,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alarm_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"alarm_id" uuid NOT NULL,
	"from_state" "scada_alarm_state",
	"to_state" "scada_alarm_state" NOT NULL,
	"actor_id" uuid,
	"note" text NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "alarms" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"telemetry_point_id" uuid NOT NULL,
	"state" "scada_alarm_state" DEFAULT 'ACTIVE_UNACK' NOT NULL,
	"severity" "asset_criticality" NOT NULL,
	"message" text NOT NULL,
	"reactivation_count" integer DEFAULT 0 NOT NULL,
	"activated_at" timestamp with time zone NOT NULL,
	"acknowledged_at" timestamp with time zone,
	"acknowledged_by_actor_id" uuid,
	"returned_to_normal_at" timestamp with time zone,
	"cleared_at" timestamp with time zone,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_alarms_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "asset_availability_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"work_order_id" uuid,
	"availability_kind" "availability_kind" NOT NULL,
	"capacity_reduction_pct" numeric(7, 4) NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_avail_cap_pct" CHECK ("asset_availability_events"."capacity_reduction_pct" >= 0 AND "asset_availability_events"."capacity_reduction_pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"parent_asset_id" uuid,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"asset_class" text NOT NULL,
	"criticality" "asset_criticality" NOT NULL,
	"operational_status" "asset_operational_status" DEFAULT 'OPERATIONAL' NOT NULL,
	"availability_pct" numeric(7, 4) DEFAULT '100.0000' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_assets_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_assets_no_self_parent" CHECK ("assets"."parent_asset_id" IS NULL OR "assets"."parent_asset_id" <> "assets"."id")
);
--> statement-breakpoint
CREATE TABLE "facilities" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"facility_type" text NOT NULL,
	"location" text NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_facilities_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "telemetry_points" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"tag" text NOT NULL,
	"variable_name" text NOT NULL,
	"unit" text NOT NULL,
	"min_normal" numeric(18, 6) NOT NULL,
	"max_normal" numeric(18, 6) NOT NULL,
	"critical_threshold" numeric(18, 6) NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_tel_pts_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "telemetry_readings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"telemetry_point_id" uuid NOT NULL,
	"value" numeric(18, 6),
	"unit" text NOT NULL,
	"quality" "telemetry_quality" NOT NULL,
	"source_ref" text NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "work_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"asset_id" uuid NOT NULL,
	"alarm_id" uuid,
	"order_number" text NOT NULL,
	"order_type" "work_order_type" DEFAULT 'CORRECTIVE' NOT NULL,
	"priority" "asset_criticality" NOT NULL,
	"status" "work_order_status" DEFAULT 'DRAFT' NOT NULL,
	"title" text NOT NULL,
	"description" text NOT NULL,
	"capacity_impact_pct" numeric(7, 4) DEFAULT '0.0000' NOT NULL,
	"requester_actor_id" uuid NOT NULL,
	"approver_actor_id" uuid,
	"rejection_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_wo_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_wo_sod_approver" CHECK ("work_orders"."approver_actor_id" IS NULL OR "work_orders"."approver_actor_id" <> "work_orders"."requester_actor_id"),
	CONSTRAINT "chk_wo_cap_pct" CHECK ("work_orders"."capacity_impact_pct" >= 0 AND "work_orders"."capacity_impact_pct" <= 100)
);
--> statement-breakpoint
CREATE TABLE "oil_production_units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"primary_asset_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"nominal_capacity_bpd" numeric(18, 4) NOT NULL,
	"available_capacity_bpd" numeric(18, 4) NOT NULL,
	"realized_production_bpd" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"reference_temp_c" numeric(6, 2) DEFAULT '15.00' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_oil_units_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_oil_units_cap" CHECK ("oil_production_units"."nominal_capacity_bpd" >= 0 AND "oil_production_units"."available_capacity_bpd" >= 0 AND "oil_production_units"."available_capacity_bpd" <= "oil_production_units"."nominal_capacity_bpd" AND "oil_production_units"."realized_production_bpd" >= 0 AND "oil_production_units"."realized_production_bpd" <= "oil_production_units"."nominal_capacity_bpd")
);
--> statement-breakpoint
ALTER TABLE "actors" ADD CONSTRAINT "actors_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actors" ADD CONSTRAINT "fk_actors_dept_ws" FOREIGN KEY ("workspace_id","department_id") REFERENCES "public"."departments"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "actors" ADD CONSTRAINT "fk_actors_role_ws" FOREIGN KEY ("workspace_id","role_id") REFERENCES "public"."roles"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "departments" ADD CONSTRAINT "departments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "idempotency_records" ADD CONSTRAINT "idempotency_records_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_executions" ADD CONSTRAINT "qa_executions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "qa_fault_configs" ADD CONSTRAINT "qa_fault_configs_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "role_permissions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "role_permissions" ADD CONSTRAINT "fk_role_perms_role_ws" FOREIGN KEY ("workspace_id","role_id") REFERENCES "public"."roles"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "roles" ADD CONSTRAINT "roles_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "fk_sessions_actor_ws" FOREIGN KEY ("workspace_id","active_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_temporal_events" ADD CONSTRAINT "workspace_temporal_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_events" ADD CONSTRAINT "alarm_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_events" ADD CONSTRAINT "fk_alarm_ev_alarm_ws" FOREIGN KEY ("workspace_id","alarm_id") REFERENCES "public"."alarms"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarm_events" ADD CONSTRAINT "fk_alarm_ev_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "alarms_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "fk_alarms_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "fk_alarms_pt_ws" FOREIGN KEY ("workspace_id","telemetry_point_id") REFERENCES "public"."telemetry_points"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "alarms" ADD CONSTRAINT "fk_alarms_ack_actor_ws" FOREIGN KEY ("workspace_id","acknowledged_by_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_availability_events" ADD CONSTRAINT "asset_availability_events_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_availability_events" ADD CONSTRAINT "fk_avail_ev_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "asset_availability_events" ADD CONSTRAINT "fk_avail_ev_wo_ws" FOREIGN KEY ("workspace_id","work_order_id") REFERENCES "public"."work_orders"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "assets_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_facility_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "assets" ADD CONSTRAINT "fk_assets_parent_ws" FOREIGN KEY ("workspace_id","parent_asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "facilities" ADD CONSTRAINT "facilities_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_points" ADD CONSTRAINT "telemetry_points_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_points" ADD CONSTRAINT "fk_tel_pts_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_readings" ADD CONSTRAINT "telemetry_readings_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "telemetry_readings" ADD CONSTRAINT "fk_tel_read_pt_ws" FOREIGN KEY ("workspace_id","telemetry_point_id") REFERENCES "public"."telemetry_points"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "work_orders_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "fk_wo_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "fk_wo_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "fk_wo_alarm_ws" FOREIGN KEY ("workspace_id","alarm_id") REFERENCES "public"."alarms"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "fk_wo_req_actor_ws" FOREIGN KEY ("workspace_id","requester_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "work_orders" ADD CONSTRAINT "fk_wo_app_actor_ws" FOREIGN KEY ("workspace_id","approver_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_production_units" ADD CONSTRAINT "oil_production_units_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_production_units" ADD CONSTRAINT "fk_oil_units_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "oil_production_units" ADD CONSTRAINT "fk_oil_units_asset_ws" FOREIGN KEY ("workspace_id","primary_asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_actors_ws_code" ON "actors" USING btree ("workspace_id","employee_code");--> statement-breakpoint
CREATE INDEX "idx_audit_ws_epoch_seq" ON "audit_logs" USING btree ("workspace_id","reset_epoch","seq");--> statement-breakpoint
CREATE INDEX "idx_audit_corr" ON "audit_logs" USING btree ("correlation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_depts_ws_code" ON "departments" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_idemp_ws_route_key_active" ON "idempotency_records" USING btree ("workspace_id","route","idempotency_key") WHERE "idempotency_records"."qa_idempotency_bypassed" = false;--> statement-breakpoint
CREATE INDEX "idx_idemp_ws_created" ON "idempotency_records" USING btree ("workspace_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_qa_exec_ws_rec" ON "qa_executions" USING btree ("workspace_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_qa_fault_ws" ON "qa_fault_configs" USING btree ("workspace_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_role_perms_ws_role_perm" ON "role_permissions" USING btree ("workspace_id","role_id","permission_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_roles_ws_code" ON "roles" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_sessions_token_hash" ON "sessions" USING btree ("token_hash");--> statement-breakpoint
CREATE INDEX "idx_sessions_ws" ON "sessions" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "idx_wte_ws_sim_status" ON "workspace_temporal_events" USING btree ("workspace_id","status","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_workspaces_visitor_key" ON "workspaces" USING btree ("visitor_key");--> statement-breakpoint
CREATE INDEX "idx_alarm_ev_ws_alarm_rec" ON "alarm_events" USING btree ("workspace_id","alarm_id","recorded_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_alarms_open_per_point" ON "alarms" USING btree ("workspace_id","telemetry_point_id") WHERE "alarms"."state" <> 'NORMAL';--> statement-breakpoint
CREATE INDEX "idx_alarms_ws_state" ON "alarms" USING btree ("workspace_id","state");--> statement-breakpoint
CREATE INDEX "idx_avail_ev_ws_asset_active" ON "asset_availability_events" USING btree ("workspace_id","asset_id","is_active");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_assets_ws_code" ON "assets" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_facilities_ws_code" ON "facilities" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_tel_pts_ws_tag" ON "telemetry_points" USING btree ("workspace_id","tag");--> statement-breakpoint
CREATE INDEX "idx_tel_read_ws_pt_sim" ON "telemetry_readings" USING btree ("workspace_id","telemetry_point_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_wo_ws_number" ON "work_orders" USING btree ("workspace_id","order_number");--> statement-breakpoint
CREATE INDEX "idx_wo_ws_status" ON "work_orders" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_oil_units_ws_code" ON "oil_production_units" USING btree ("workspace_id","code");