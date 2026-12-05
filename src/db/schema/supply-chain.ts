import { sql } from "drizzle-orm";
import {
  bigint,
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
import { costCenters } from "./finance";
import { actors, workspaces } from "./platform";

export const purchaseRequisitionStatusEnum = pgEnum("pr_status", [
  "PENDING_APPROVAL",
  "APPROVED",
  "REJECTED",
  "CONVERTED_TO_PO",
]);

export const purchaseOrderStatusEnum = pgEnum("po_status", [
  "OPEN",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
]);

export const logisticsStatusEnum = pgEnum("logistics_status", [
  "IN_TRANSIT",
  "DELIVERED_TO_SITE",
  "INSPECTED",
]);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    category: text("category").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_suppliers_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_suppliers_ws_code").on(table.workspaceId, table.code),
  ]
);

export const spareParts = pgTable(
  "spare_parts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    unit: text("unit").notNull(),
    stockQuantity: numeric("stock_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    minStockQuantity: numeric("min_stock_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    unitCostMinor: bigint("unit_cost_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_spare_parts_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_spare_parts_ws_code").on(table.workspaceId, table.code),
    check(
      "chk_spare_parts_vals",
      sql`${table.stockQuantity} >= 0 AND ${table.minStockQuantity} >= 0 AND ${table.unitCostMinor} >= 0`
    ),
  ]
);

export const purchaseRequisitions = pgTable(
  "purchase_requisitions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    prNumber: text("pr_number").notNull(),
    costCenterId: uuid("cost_center_id").notNull(),
    sparePartId: uuid("spare_part_id").notNull(),
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    estimatedAmountMinor: bigint("estimated_amount_minor", {
      mode: "number",
    }).notNull(),
    currency: text("currency").notNull().default("USD"),
    justification: text("justification").notNull(),
    status: purchaseRequisitionStatusEnum("status")
      .notNull()
      .default("PENDING_APPROVAL"),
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
    unique("uq_pr_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_pr_ws_num").on(table.workspaceId, table.prNumber),
    index("idx_pr_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.costCenterId],
      foreignColumns: [costCenters.workspaceId, costCenters.id],
      name: "fk_pr_cc_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.sparePartId],
      foreignColumns: [spareParts.workspaceId, spareParts.id],
      name: "fk_pr_part_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.requesterActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_pr_req_actor_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.approverActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_pr_app_actor_ws",
    }),
    check(
      "chk_pr_sod",
      sql`${table.approverActorId} IS NULL OR ${table.approverActorId} <> ${table.requesterActorId}`
    ),
    check(
      "chk_pr_vals",
      sql`${table.quantity} > 0 AND ${table.estimatedAmountMinor} > 0`
    ),
  ]
);

export const purchaseOrders = pgTable(
  "purchase_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    poNumber: text("po_number").notNull(),
    purchaseRequisitionId: uuid("purchase_requisition_id").notNull(),
    supplierId: uuid("supplier_id").notNull(),
    sparePartId: uuid("spare_part_id").notNull(),
    costCenterId: uuid("cost_center_id").notNull(),
    quoteReference: text("quote_reference").notNull(),
    orderedQuantity: numeric("ordered_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    receivedQuantity: numeric("received_quantity", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    totalAmountMinor: bigint("total_amount_minor", {
      mode: "number",
    }).notNull(),
    currency: text("currency").notNull().default("USD"),
    status: purchaseOrderStatusEnum("status").notNull().default("OPEN"),
    actorId: uuid("actor_id").notNull(),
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
    unique("uq_po_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_po_ws_num").on(table.workspaceId, table.poNumber),
    index("idx_po_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.purchaseRequisitionId],
      foreignColumns: [purchaseRequisitions.workspaceId, purchaseRequisitions.id],
      name: "fk_po_pr_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.supplierId],
      foreignColumns: [suppliers.workspaceId, suppliers.id],
      name: "fk_po_supplier_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.sparePartId],
      foreignColumns: [spareParts.workspaceId, spareParts.id],
      name: "fk_po_part_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.costCenterId],
      foreignColumns: [costCenters.workspaceId, costCenters.id],
      name: "fk_po_cc_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_po_actor_ws",
    }),
    check(
      "chk_po_vals",
      sql`${table.orderedQuantity} > 0 AND ${table.receivedQuantity} >= 0 AND ${table.receivedQuantity} <= ${table.orderedQuantity} AND ${table.totalAmountMinor} > 0`
    ),
  ]
);

export const goodsReceipts = pgTable(
  "goods_receipts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    receiptNumber: text("receipt_number").notNull(),
    purchaseOrderId: uuid("purchase_order_id").notNull(),
    sparePartId: uuid("spare_part_id").notNull(),
    receivedQuantity: numeric("received_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    logisticsTrackingRef: text("logistics_tracking_ref").notNull(),
    logisticsStatus: logisticsStatusEnum("logistics_status")
      .notNull()
      .default("DELIVERED_TO_SITE"),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("uq_gr_ws_num").on(table.workspaceId, table.receiptNumber),
    index("idx_gr_ws_po").on(table.workspaceId, table.purchaseOrderId),
    foreignKey({
      columns: [table.workspaceId, table.purchaseOrderId],
      foreignColumns: [purchaseOrders.workspaceId, purchaseOrders.id],
      name: "fk_gr_po_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.sparePartId],
      foreignColumns: [spareParts.workspaceId, spareParts.id],
      name: "fk_gr_part_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_gr_actor_ws",
    }),
    check("chk_gr_qty", sql`${table.receivedQuantity} > 0`),
  ]
);