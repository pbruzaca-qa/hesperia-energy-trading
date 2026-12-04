import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { actors, workspaces } from "./platform";

export const assetCriticalityEnum = pgEnum("asset_criticality", [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export const assetOperationalStatusEnum = pgEnum("asset_operational_status", [
  "OPERATIONAL",
  "DEGRADED",
  "OUT_OF_SERVICE",
]);

export const telemetryQualityEnum = pgEnum("telemetry_quality", [
  "NORMAL",
  "ABNORMAL",
  "ABSENT",
  "DEGRADED",
  "INVALID",
]);

export const scadaAlarmStateEnum = pgEnum("scada_alarm_state", [
  "ACTIVE_UNACK",
  "ACTIVE_ACK",
  "RTN_UNACK",
  "NORMAL",
]);

export const workOrderTypeEnum = pgEnum("work_order_type", [
  "CORRECTIVE",
  "PREVENTIVE",
]);

export const workOrderStatusEnum = pgEnum("work_order_status", [
  "DRAFT",
  "PENDING_APPROVAL",
  "APPROVED",
  "IN_EXECUTION",
  "COMPLETED",
  "REJECTED",
  "CANCELLED",
]);

export const availabilityKindEnum = pgEnum("availability_kind", [
  "PLANNED",
  "UNPLANNED",
]);

export const inspectionRatingEnum = pgEnum("inspection_rating", [
  "GOOD",
  "FAIR",
  "POOR",
  "CRITICAL",
]);

export const facilities = pgTable(
  "facilities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    facilityType: text("facility_type").notNull(),
    location: text("location").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_facilities_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_facilities_ws_code").on(table.workspaceId, table.code),
  ]
);

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    parentAssetId: uuid("parent_asset_id"),
    code: text("code").notNull(),
    name: text("name").notNull(),
    assetClass: text("asset_class").notNull(),
    criticality: assetCriticalityEnum("criticality").notNull(),
    operationalStatus: assetOperationalStatusEnum("operational_status")
      .notNull()
      .default("OPERATIONAL"),
    availabilityPct: numeric("availability_pct", { precision: 7, scale: 4 })
      .notNull()
      .default("100.0000"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_assets_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_assets_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_assets_facility_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.parentAssetId],
      foreignColumns: [table.workspaceId, table.id],
      name: "fk_assets_parent_ws",
    }),
    check(
      "chk_assets_no_self_parent",
      sql`${table.parentAssetId} IS NULL OR ${table.parentAssetId} <> ${table.id}`
    ),
  ]
);

export const telemetryPoints = pgTable(
  "telemetry_points",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").notNull(),
    tag: text("tag").notNull(),
    variableName: text("variable_name").notNull(),
    unit: text("unit").notNull(),
    minNormal: numeric("min_normal", { precision: 18, scale: 6 }).notNull(),
    maxNormal: numeric("max_normal", { precision: 18, scale: 6 }).notNull(),
    criticalThreshold: numeric("critical_threshold", {
      precision: 18,
      scale: 6,
    }).notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_tel_pts_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_tel_pts_ws_tag").on(table.workspaceId, table.tag),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_tel_pts_asset_ws",
    }).onDelete("cascade"),
  ]
);

export const telemetryReadings = pgTable(
  "telemetry_readings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    telemetryPointId: uuid("telemetry_point_id").notNull(),
    value: numeric("value", { precision: 18, scale: 6 }),
    unit: text("unit").notNull(),
    quality: telemetryQualityEnum("quality").notNull(),
    sourceRef: text("source_ref").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_tel_read_ws_pt_sim").on(
      table.workspaceId,
      table.telemetryPointId,
      table.simulatedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.telemetryPointId],
      foreignColumns: [telemetryPoints.workspaceId, telemetryPoints.id],
      name: "fk_tel_read_pt_ws",
    }).onDelete("cascade"),
  ]
);

export const alarms = pgTable(
  "alarms",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").notNull(),
    telemetryPointId: uuid("telemetry_point_id").notNull(),
    state: scadaAlarmStateEnum("state").notNull().default("ACTIVE_UNACK"),
    severity: assetCriticalityEnum("severity").notNull(),
    message: text("message").notNull(),
    reactivationCount: integer("reactivation_count").notNull().default(0),
    activatedAt: timestamp("activated_at", { withTimezone: true }).notNull(),
    acknowledgedAt: timestamp("acknowledged_at", { withTimezone: true }),
    acknowledgedByActorId: uuid("acknowledged_by_actor_id"),
    returnedToNormalAt: timestamp("returned_to_normal_at", {
      withTimezone: true,
    }),
    clearedAt: timestamp("cleared_at", { withTimezone: true }),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_alarms_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_alarms_open_per_point")
      .on(table.workspaceId, table.telemetryPointId)
      .where(sql`${table.state} <> 'NORMAL'`),
    index("idx_alarms_ws_state").on(table.workspaceId, table.state),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_alarms_asset_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.telemetryPointId],
      foreignColumns: [telemetryPoints.workspaceId, telemetryPoints.id],
      name: "fk_alarms_pt_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.acknowledgedByActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_alarms_ack_actor_ws",
    }),
  ]
);

export const alarmEvents = pgTable(
  "alarm_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    alarmId: uuid("alarm_id").notNull(),
    fromState: scadaAlarmStateEnum("from_state"),
    toState: scadaAlarmStateEnum("to_state").notNull(),
    actorId: uuid("actor_id"),
    note: text("note").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_alarm_ev_ws_alarm_rec").on(
      table.workspaceId,
      table.alarmId,
      table.recordedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.alarmId],
      foreignColumns: [alarms.workspaceId, alarms.id],
      name: "fk_alarm_ev_alarm_ws",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_alarm_ev_actor_ws",
    }),
  ]
);

export const workOrders = pgTable(
  "work_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    alarmId: uuid("alarm_id"),
    orderNumber: text("order_number").notNull(),
    orderType: workOrderTypeEnum("order_type").notNull().default("CORRECTIVE"),
    priority: assetCriticalityEnum("priority").notNull(),
    status: workOrderStatusEnum("status").notNull().default("DRAFT"),
    title: text("title").notNull(),
    description: text("description").notNull(),
    capacityImpactPct: numeric("capacity_impact_pct", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    requesterActorId: uuid("requester_actor_id").notNull(),
    approverActorId: uuid("approver_actor_id"),
    rejectionReason: text("rejection_reason"),
    version: integer("version").notNull().default(1),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_wo_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_wo_ws_number").on(table.workspaceId, table.orderNumber),
    index("idx_wo_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_wo_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_wo_asset_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.alarmId],
      foreignColumns: [alarms.workspaceId, alarms.id],
      name: "fk_wo_alarm_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.requesterActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_wo_req_actor_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.approverActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_wo_app_actor_ws",
    }),
    check(
      "chk_wo_sod_approver",
      sql`${table.approverActorId} IS NULL OR ${table.approverActorId} <> ${table.requesterActorId}`
    ),
    check(
      "chk_wo_cap_pct",
      sql`${table.capacityImpactPct} >= 0 AND ${table.capacityImpactPct} <= 100`
    ),
  ]
);

export const assetAvailabilityEvents = pgTable(
  "asset_availability_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    assetId: uuid("asset_id").notNull(),
    workOrderId: uuid("work_order_id"),
    availabilityKind: availabilityKindEnum("availability_kind").notNull(),
    capacityReductionPct: numeric("capacity_reduction_pct", {
      precision: 7,
      scale: 4,
    }).notNull(),
    startsAt: timestamp("starts_at", { withTimezone: true }).notNull(),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_avail_ev_ws_asset_active").on(
      table.workspaceId,
      table.assetId,
      table.isActive
    ),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_avail_ev_asset_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.workOrderId],
      foreignColumns: [workOrders.workspaceId, workOrders.id],
      name: "fk_avail_ev_wo_ws",
    }),
    check(
      "chk_avail_cap_pct",
      sql`${table.capacityReductionPct} >= 0 AND ${table.capacityReductionPct} <= 100`
    ),
  ]
);

export const inspections = pgTable(
  "inspections",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    inspectorActorId: uuid("inspector_actor_id").notNull(),
    rating: inspectionRatingEnum("rating").notNull(),
    findings: text("findings").notNull(),
    evidenceRef: text("evidence_ref"),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_inspections_ws_asset_sim").on(
      table.workspaceId,
      table.assetId,
      table.simulatedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_insp_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_insp_asset_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.inspectorActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_insp_actor_ws",
    }),
  ]
);

export const preventivePlans = pgTable(
  "preventive_plans",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    assetId: uuid("asset_id").notNull(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),
    intervalDays: integer("interval_days").notNull(),
    nextDueAt: timestamp("next_due_at", { withTimezone: true }).notNull(),
    lastExecutedAt: timestamp("last_executed_at", { withTimezone: true }),
    defaultPriority: assetCriticalityEnum("default_priority")
      .notNull()
      .default("MEDIUM"),
    capacityImpactPct: numeric("capacity_impact_pct", {
      precision: 7,
      scale: 4,
    })
      .notNull()
      .default("15.0000"),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_prev_plans_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_prev_plans_ws_code").on(table.workspaceId, table.code),
    index("idx_prev_plans_ws_due").on(
      table.workspaceId,
      table.isActive,
      table.nextDueAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_prev_plans_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_prev_plans_asset_ws",
    }),
    check("chk_prev_plans_interval", sql`${table.intervalDays} > 0`),
    check(
      "chk_prev_plans_cap_pct",
      sql`${table.capacityImpactPct} >= 0 AND ${table.capacityImpactPct} <= 100`
    ),
  ]
);