CREATE TYPE "public"."logistics_status" AS ENUM('IN_TRANSIT', 'DELIVERED_TO_SITE', 'INSPECTED');--> statement-breakpoint
CREATE TYPE "public"."po_status" AS ENUM('OPEN', 'PARTIALLY_RECEIVED', 'RECEIVED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."pr_status" AS ENUM('PENDING_APPROVAL', 'APPROVED', 'REJECTED', 'CONVERTED_TO_PO');--> statement-breakpoint
CREATE TYPE "public"."compliance_status" AS ENUM('COMPLIANT', 'DUE_SOON', 'OVERDUE', 'REMEDIATED');--> statement-breakpoint
CREATE TYPE "public"."document_status" AS ENUM('ACTIVE', 'SUPERSEDED', 'ARCHIVED');--> statement-breakpoint
CREATE TYPE "public"."hse_severity" AS ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');--> statement-breakpoint
CREATE TYPE "public"."hse_status" AS ENUM('REPORTED', 'INVESTIGATING', 'CLOSED');--> statement-breakpoint
CREATE TYPE "public"."risk_status" AS ENUM('OPEN', 'MITIGATING', 'CLOSED');--> statement-breakpoint
CREATE TABLE "goods_receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"receipt_number" text NOT NULL,
	"purchase_order_id" uuid NOT NULL,
	"spare_part_id" uuid NOT NULL,
	"received_quantity" numeric(18, 4) NOT NULL,
	"logistics_tracking_ref" text NOT NULL,
	"logistics_status" "logistics_status" DEFAULT 'DELIVERED_TO_SITE' NOT NULL,
	"actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_gr_qty" CHECK ("goods_receipts"."received_quantity" > 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_orders" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"po_number" text NOT NULL,
	"purchase_requisition_id" uuid NOT NULL,
	"supplier_id" uuid NOT NULL,
	"spare_part_id" uuid NOT NULL,
	"cost_center_id" uuid NOT NULL,
	"quote_reference" text NOT NULL,
	"ordered_quantity" numeric(18, 4) NOT NULL,
	"received_quantity" numeric(18, 4) DEFAULT '0.0000' NOT NULL,
	"total_amount_minor" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"status" "po_status" DEFAULT 'OPEN' NOT NULL,
	"actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_po_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_po_vals" CHECK ("purchase_orders"."ordered_quantity" > 0 AND "purchase_orders"."received_quantity" >= 0 AND "purchase_orders"."received_quantity" <= "purchase_orders"."ordered_quantity" AND "purchase_orders"."total_amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "purchase_requisitions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"pr_number" text NOT NULL,
	"cost_center_id" uuid NOT NULL,
	"spare_part_id" uuid NOT NULL,
	"quantity" numeric(18, 4) NOT NULL,
	"estimated_amount_minor" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"justification" text NOT NULL,
	"status" "pr_status" DEFAULT 'PENDING_APPROVAL' NOT NULL,
	"requester_actor_id" uuid NOT NULL,
	"approver_actor_id" uuid,
	"rejection_reason" text,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_pr_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_pr_sod" CHECK ("purchase_requisitions"."approver_actor_id" IS NULL OR "purchase_requisitions"."approver_actor_id" <> "purchase_requisitions"."requester_actor_id"),
	CONSTRAINT "chk_pr_vals" CHECK ("purchase_requisitions"."quantity" > 0 AND "purchase_requisitions"."estimated_amount_minor" > 0)
);
--> statement-breakpoint
CREATE TABLE "spare_parts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"unit" text NOT NULL,
	"stock_quantity" numeric(18, 4) NOT NULL,
	"min_stock_quantity" numeric(18, 4) NOT NULL,
	"unit_cost_minor" bigint NOT NULL,
	"currency" text DEFAULT 'USD' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_spare_parts_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_spare_parts_vals" CHECK ("spare_parts"."stock_quantity" >= 0 AND "spare_parts"."min_stock_quantity" >= 0 AND "spare_parts"."unit_cost_minor" >= 0)
);
--> statement-breakpoint
CREATE TABLE "suppliers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"name" text NOT NULL,
	"category" text NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_suppliers_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "compliance_obligations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"code" text NOT NULL,
	"authority" text NOT NULL,
	"title" text NOT NULL,
	"due_at" timestamp with time zone NOT NULL,
	"status" "compliance_status" DEFAULT 'COMPLIANT' NOT NULL,
	"owner_actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_comp_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "document_versions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"version_number" integer NOT NULL,
	"content_summary" text NOT NULL,
	"checksum_sha256" text NOT NULL,
	"author_actor_id" uuid NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "chk_doc_ver_num" CHECK ("document_versions"."version_number" >= 1)
);
--> statement-breakpoint
CREATE TABLE "documents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"doc_code" text NOT NULL,
	"title" text NOT NULL,
	"domain" text NOT NULL,
	"current_version" integer DEFAULT 1 NOT NULL,
	"status" "document_status" DEFAULT 'ACTIVE' NOT NULL,
	"created_by_actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_documents_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "hse_incidents" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"incident_number" text NOT NULL,
	"facility_id" uuid NOT NULL,
	"asset_id" uuid,
	"severity" "hse_severity" NOT NULL,
	"category" text NOT NULL,
	"description" text NOT NULL,
	"status" "hse_status" DEFAULT 'REPORTED' NOT NULL,
	"reported_by_actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"recorded_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_hse_ws_id" UNIQUE("workspace_id","id")
);
--> statement-breakpoint
CREATE TABLE "risk_assessments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"facility_id" uuid NOT NULL,
	"code" text NOT NULL,
	"title" text NOT NULL,
	"category" text NOT NULL,
	"likelihood_score" integer NOT NULL,
	"impact_score" integer NOT NULL,
	"risk_score" integer NOT NULL,
	"mitigation_plan" text NOT NULL,
	"status" "risk_status" DEFAULT 'OPEN' NOT NULL,
	"owner_actor_id" uuid NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"simulated_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "uq_risk_ws_id" UNIQUE("workspace_id","id"),
	CONSTRAINT "chk_risk_scores" CHECK ("risk_assessments"."likelihood_score" BETWEEN 1 AND 5 AND "risk_assessments"."impact_score" BETWEEN 1 AND 5 AND "risk_assessments"."risk_score" = "risk_assessments"."likelihood_score" * "risk_assessments"."impact_score")
);
--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "goods_receipts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "fk_gr_po_ws" FOREIGN KEY ("workspace_id","purchase_order_id") REFERENCES "public"."purchase_orders"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "fk_gr_part_ws" FOREIGN KEY ("workspace_id","spare_part_id") REFERENCES "public"."spare_parts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "goods_receipts" ADD CONSTRAINT "fk_gr_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "fk_po_pr_ws" FOREIGN KEY ("workspace_id","purchase_requisition_id") REFERENCES "public"."purchase_requisitions"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "fk_po_supplier_ws" FOREIGN KEY ("workspace_id","supplier_id") REFERENCES "public"."suppliers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "fk_po_part_ws" FOREIGN KEY ("workspace_id","spare_part_id") REFERENCES "public"."spare_parts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "fk_po_cc_ws" FOREIGN KEY ("workspace_id","cost_center_id") REFERENCES "public"."cost_centers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_orders" ADD CONSTRAINT "fk_po_actor_ws" FOREIGN KEY ("workspace_id","actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "purchase_requisitions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "fk_pr_cc_ws" FOREIGN KEY ("workspace_id","cost_center_id") REFERENCES "public"."cost_centers"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "fk_pr_part_ws" FOREIGN KEY ("workspace_id","spare_part_id") REFERENCES "public"."spare_parts"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "fk_pr_req_actor_ws" FOREIGN KEY ("workspace_id","requester_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "purchase_requisitions" ADD CONSTRAINT "fk_pr_app_actor_ws" FOREIGN KEY ("workspace_id","approver_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_obligations" ADD CONSTRAINT "compliance_obligations_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "compliance_obligations" ADD CONSTRAINT "fk_comp_owner_ws" FOREIGN KEY ("workspace_id","owner_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "document_versions_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "fk_doc_ver_doc_ws" FOREIGN KEY ("workspace_id","document_id") REFERENCES "public"."documents"("workspace_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "document_versions" ADD CONSTRAINT "fk_doc_ver_actor_ws" FOREIGN KEY ("workspace_id","author_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "documents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "documents" ADD CONSTRAINT "fk_docs_actor_ws" FOREIGN KEY ("workspace_id","created_by_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hse_incidents" ADD CONSTRAINT "hse_incidents_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hse_incidents" ADD CONSTRAINT "fk_hse_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hse_incidents" ADD CONSTRAINT "fk_hse_asset_ws" FOREIGN KEY ("workspace_id","asset_id") REFERENCES "public"."assets"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "hse_incidents" ADD CONSTRAINT "fk_hse_actor_ws" FOREIGN KEY ("workspace_id","reported_by_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "risk_assessments_workspace_id_workspaces_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspaces"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "fk_risk_fac_ws" FOREIGN KEY ("workspace_id","facility_id") REFERENCES "public"."facilities"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "risk_assessments" ADD CONSTRAINT "fk_risk_owner_ws" FOREIGN KEY ("workspace_id","owner_actor_id") REFERENCES "public"."actors"("workspace_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "uq_gr_ws_num" ON "goods_receipts" USING btree ("workspace_id","receipt_number");--> statement-breakpoint
CREATE INDEX "idx_gr_ws_po" ON "goods_receipts" USING btree ("workspace_id","purchase_order_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_po_ws_num" ON "purchase_orders" USING btree ("workspace_id","po_number");--> statement-breakpoint
CREATE INDEX "idx_po_ws_status" ON "purchase_orders" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_pr_ws_num" ON "purchase_requisitions" USING btree ("workspace_id","pr_number");--> statement-breakpoint
CREATE INDEX "idx_pr_ws_status" ON "purchase_requisitions" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_spare_parts_ws_code" ON "spare_parts" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_suppliers_ws_code" ON "suppliers" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_comp_ws_code" ON "compliance_obligations" USING btree ("workspace_id","code");--> statement-breakpoint
CREATE INDEX "idx_comp_ws_status" ON "compliance_obligations" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_doc_ver_ws_doc_num" ON "document_versions" USING btree ("workspace_id","document_id","version_number");--> statement-breakpoint
CREATE INDEX "idx_doc_ver_ws_doc" ON "document_versions" USING btree ("workspace_id","document_id");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_documents_ws_code" ON "documents" USING btree ("workspace_id","doc_code");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_hse_ws_num" ON "hse_incidents" USING btree ("workspace_id","incident_number");--> statement-breakpoint
CREATE INDEX "idx_hse_ws_sim" ON "hse_incidents" USING btree ("workspace_id","simulated_at");--> statement-breakpoint
CREATE UNIQUE INDEX "uq_risk_ws_code" ON "risk_assessments" USING btree ("workspace_id","code");