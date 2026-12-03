import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  serial,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const temporalEventStatusEnum = pgEnum("temporal_event_status", [
  "PENDING",
  "PROCESSED",
  "FAILED",
]);

export const auditOutcomeEnum = pgEnum("audit_outcome", [
  "SUCCESS",
  "REJECTED",
  "FAILED",
]);

export const auditEventCategoryEnum = pgEnum("audit_event_category", [
  "BUSINESS",
  "TECHNICAL",
  "UNEXPECTED_FAULT",
  "QA_INJECTED_FAULT",
]);

export const workspaces = pgTable(
  "workspaces",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    visitorKey: text("visitor_key").notNull(),
    resetEpoch: integer("reset_epoch").notNull().default(1),
    simulatedNow: timestamp("simulated_now", { withTimezone: true })
      .notNull()
      .defaultNow(),
    exploratoryModeEnabled: boolean("exploratory_mode_enabled")
      .notNull()
      .default(false),
    exploratorySeed: text("exploratory_seed"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [uniqueIndex("uq_workspaces_visitor_key").on(table.visitorKey)]
);

export const workspaceTemporalEvents = pgTable(
  "workspace_temporal_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    eventType: text("event_type").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().notNull(),
    status: temporalEventStatusEnum("status").notNull().default("PENDING"),
    failureReason: text("failure_reason"),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_wte_ws_sim_status").on(
      table.workspaceId,
      table.status,
      table.simulatedAt
    ),
  ]
);

export const departments = pgTable(
  "departments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_depts_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_depts_ws_code").on(table.workspaceId, table.code),
  ]
);

export const roles = pgTable(
  "roles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    approvalLimitMinor: bigint("approval_limit_minor", { mode: "number" })
      .notNull()
      .default(0),
    maxCriticalityLevel: integer("max_criticality_level").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_roles_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_roles_ws_code").on(table.workspaceId, table.code),
  ]
);

export const rolePermissions = pgTable(
  "role_permissions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    roleId: uuid("role_id").notNull(),
    permissionCode: text("permission_code").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_role_perms_ws_role_perm").on(
      table.workspaceId,
      table.roleId,
      table.permissionCode
    ),
    foreignKey({
      columns: [table.workspaceId, table.roleId],
      foreignColumns: [roles.workspaceId, roles.id],
      name: "fk_role_perms_role_ws",
    }).onDelete("cascade"),
  ]
);

export const actors = pgTable(
  "actors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    departmentId: uuid("department_id").notNull(),
    roleId: uuid("role_id").notNull(),
    employeeCode: text("employee_code").notNull(),
    displayName: text("display_name").notNull(),
    jobTitle: text("job_title").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_actors_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_actors_ws_code").on(table.workspaceId, table.employeeCode),
    foreignKey({
      columns: [table.workspaceId, table.departmentId],
      foreignColumns: [departments.workspaceId, departments.id],
      name: "fk_actors_dept_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.roleId],
      foreignColumns: [roles.workspaceId, roles.id],
      name: "fk_actors_role_ws",
    }),
  ]
);

export const sessions = pgTable(
  "sessions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    activeActorId: uuid("active_actor_id").notNull(),
    tokenHash: text("token_hash").notNull(),
    isQaAutomation: boolean("is_qa_automation").notNull().default(false),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_sessions_token_hash").on(table.tokenHash),
    index("idx_sessions_ws").on(table.workspaceId),
    foreignKey({
      columns: [table.workspaceId, table.activeActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_sessions_actor_ws",
    }),
  ]
);

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    seq: serial("seq").notNull(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    resetEpoch: integer("reset_epoch").notNull(),
    sessionId: uuid("session_id"),
    actorId: uuid("actor_id"),
    correlationId: text("correlation_id").notNull(),
    eventCategory: auditEventCategoryEnum("event_category").notNull(),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id"),
    beforeState: jsonb("before_state").$type<Record<string, unknown> | null>(),
    afterState: jsonb("after_state").$type<Record<string, unknown> | null>(),
    outcome: auditOutcomeEnum("outcome").notNull(),
    reason: text("reason"),
    qaInjectedFault: boolean("qa_injected_fault").notNull().default(false),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_audit_ws_epoch_seq").on(
      table.workspaceId,
      table.resetEpoch,
      table.seq
    ),
    index("idx_audit_corr").on(table.correlationId),
  ]
);

export const idempotencyRecords = pgTable(
  "idempotency_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    idempotencyKey: text("idempotency_key").notNull(),
    route: text("route").notNull(),
    requestHash: text("request_hash").notNull(),
    responseStatus: integer("response_status").notNull(),
    responseBody: jsonb("response_body")
      .$type<Record<string, unknown>>()
      .notNull(),
    qaIdempotencyBypassed: boolean("qa_idempotency_bypassed")
      .notNull()
      .default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_idemp_ws_route_key_active")
      .on(table.workspaceId, table.route, table.idempotencyKey)
      .where(sql`${table.qaIdempotencyBypassed} = false`),
    index("idx_idemp_ws_created").on(table.workspaceId, table.createdAt),
  ]
);

export const qaFaultConfigs = pgTable(
  "qa_fault_configs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    injectHttpStatus: integer("inject_http_status"),
    targetRoutePattern: text("target_route_pattern"),
    bypassClientValidation: boolean("bypass_client_validation")
      .notNull()
      .default(false),
    disableIdempotency: boolean("disable_idempotency")
      .notNull()
      .default(false),
    staleBalanceSimulation: boolean("stale_balance_simulation")
      .notNull()
      .default(false),
    updatedBySessionId: uuid("updated_by_session_id"),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_qa_fault_ws").on(table.workspaceId),
    check(
      "chk_qa_fault_http_status",
      sql`${table.injectHttpStatus} IS NULL OR ${table.injectHttpStatus} IN (429, 500, 504)`
    ),
  ]
);

export const qaExecutions = pgTable(
  "qa_executions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    scenario: text("scenario").notNull(),
    executionMode: text("execution_mode").notNull(),
    step: text("step").notNull(),
    outcome: text("outcome").notNull(),
    defectType: text("defect_type"),
    severity: text("severity"),
    oracleResult: text("oracle_result"),
    evidence: jsonb("evidence").$type<Record<string, unknown>>(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [index("idx_qa_exec_ws_rec").on(table.workspaceId, table.recordedAt)]
);