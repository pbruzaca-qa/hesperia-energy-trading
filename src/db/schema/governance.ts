import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { assets, facilities } from "./assets";
import { actors, workspaces } from "./platform";

export const riskStatusEnum = pgEnum("risk_status", [
  "OPEN",
  "MITIGATING",
  "CLOSED",
]);

export const hseSeverityEnum = pgEnum("hse_severity", [
  "LOW",
  "MEDIUM",
  "HIGH",
  "CRITICAL",
]);

export const hseStatusEnum = pgEnum("hse_status", [
  "REPORTED",
  "INVESTIGATING",
  "CLOSED",
]);

export const complianceStatusEnum = pgEnum("compliance_status", [
  "COMPLIANT",
  "DUE_SOON",
  "OVERDUE",
  "REMEDIATED",
]);

export const documentStatusEnum = pgEnum("document_status", [
  "ACTIVE",
  "SUPERSEDED",
  "ARCHIVED",
]);

export const riskAssessments = pgTable(
  "risk_assessments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    code: text("code").notNull(),
    title: text("title").notNull(),
    category: text("category").notNull(),
    likelihoodScore: integer("likelihood_score").notNull(),
    impactScore: integer("impact_score").notNull(),
    riskScore: integer("risk_score").notNull(),
    mitigationPlan: text("mitigation_plan").notNull(),
    status: riskStatusEnum("status").notNull().default("OPEN"),
    ownerActorId: uuid("owner_actor_id").notNull(),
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
    unique("uq_risk_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_risk_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_risk_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.ownerActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_risk_owner_ws",
    }),
    check(
      "chk_risk_scores",
      sql`${table.likelihoodScore} BETWEEN 1 AND 5 AND ${table.impactScore} BETWEEN 1 AND 5 AND ${table.riskScore} = ${table.likelihoodScore} * ${table.impactScore}`
    ),
  ]
);

export const hseIncidents = pgTable(
  "hse_incidents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    incidentNumber: text("incident_number").notNull(),
    facilityId: uuid("facility_id").notNull(),
    assetId: uuid("asset_id"),
    severity: hseSeverityEnum("severity").notNull(),
    category: text("category").notNull(),
    description: text("description").notNull(),
    status: hseStatusEnum("status").notNull().default("REPORTED"),
    reportedByActorId: uuid("reported_by_actor_id").notNull(),
    version: integer("version").notNull().default(1),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_hse_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_hse_ws_num").on(table.workspaceId, table.incidentNumber),
    index("idx_hse_ws_sim").on(table.workspaceId, table.simulatedAt),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_hse_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.assetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_hse_asset_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.reportedByActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_hse_actor_ws",
    }),
  ]
);

export const complianceObligations = pgTable(
  "compliance_obligations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    authority: text("authority").notNull(),
    title: text("title").notNull(),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: complianceStatusEnum("status").notNull().default("COMPLIANT"),
    ownerActorId: uuid("owner_actor_id").notNull(),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_comp_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_comp_ws_code").on(table.workspaceId, table.code),
    index("idx_comp_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.ownerActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_comp_owner_ws",
    }),
  ]
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    docCode: text("doc_code").notNull(),
    title: text("title").notNull(),
    domain: text("domain").notNull(),
    currentVersion: integer("current_version").notNull().default(1),
    status: documentStatusEnum("status").notNull().default("ACTIVE"),
    createdByActorId: uuid("created_by_actor_id").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_documents_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_documents_ws_code").on(table.workspaceId, table.docCode),
    foreignKey({
      columns: [table.workspaceId, table.createdByActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_docs_actor_ws",
    }),
  ]
);

export const documentVersions = pgTable(
  "document_versions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    documentId: uuid("document_id").notNull(),
    versionNumber: integer("version_number").notNull(),
    contentSummary: text("content_summary").notNull(),
    checksumSha256: text("checksum_sha256").notNull(),
    authorActorId: uuid("author_actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_doc_ver_ws_doc_num").on(
      table.workspaceId,
      table.documentId,
      table.versionNumber
    ),
    index("idx_doc_ver_ws_doc").on(table.workspaceId, table.documentId),
    foreignKey({
      columns: [table.workspaceId, table.documentId],
      foreignColumns: [documents.workspaceId, documents.id],
      name: "fk_doc_ver_doc_ws",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.workspaceId, table.authorActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_doc_ver_actor_ws",
    }),
    check("chk_doc_ver_num", sql`${table.versionNumber} >= 1`),
  ]
);