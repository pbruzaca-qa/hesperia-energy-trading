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
import { actors, workspaces } from "./platform";

export const commodityEnum = pgEnum("commodity_type", ["OIL", "GAS", "POWER"]);

export const tradeSideEnum = pgEnum("trade_side", ["BUY", "SELL"]);

export const pricingModelEnum = pgEnum("pricing_model", [
  "FIXED",
  "FLOATING",
  "HYBRID",
]);

export const contractStatusEnum = pgEnum("contract_status", [
  "DRAFT",
  "ACTIVE",
  "SUSPENDED",
  "CLOSED",
]);

export const tradeStatusEnum = pgEnum("trade_status", [
  "PENDING_APPROVAL",
  "CONFIRMED",
  "ALLOCATED",
  "DELIVERED",
  "REJECTED",
  "CANCELLED",
]);

export const scheduleSourceTypeEnum = pgEnum("schedule_source_type", [
  "OIL_TANK",
  "GAS_STREAM",
  "POWER_UNIT",
]);

export const scheduleStatusEnum = pgEnum("schedule_status", [
  "SCHEDULED",
  "IN_DELIVERY",
  "DELIVERED",
  "PARTIAL_DEVIATION",
  "CANCELLED",
]);

export const counterparties = pgTable(
  "counterparties",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    creditLimitMinor: bigint("credit_limit_minor", { mode: "number" }).notNull(),
    creditExposureMinor: bigint("credit_exposure_minor", { mode: "number" })
      .notNull()
      .default(0),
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
    unique("uq_counterparties_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_counterparties_ws_code").on(table.workspaceId, table.code),
    check(
      "chk_counterparties_credit",
      sql`${table.creditLimitMinor} >= 0 AND ${table.creditExposureMinor} >= 0`
    ),
  ]
);

export const marketIndices = pgTable(
  "market_indices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    commodity: commodityEnum("commodity").notNull(),
    unit: text("unit").notNull(),
    currency: text("currency").notNull().default("USD"),
    latestPriceMinor: bigint("latest_price_minor", { mode: "number" }).notNull(),
    quotedAt: timestamp("quoted_at", { withTimezone: true }).notNull(),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_market_indices_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_market_indices_ws_code").on(table.workspaceId, table.code),
    check("chk_market_indices_price", sql`${table.latestPriceMinor} > 0`),
  ]
);

export const contracts = pgTable(
  "contracts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    counterpartyId: uuid("counterparty_id").notNull(),
    contractNumber: text("contract_number").notNull(),
    commodity: commodityEnum("commodity").notNull(),
    side: tradeSideEnum("side").notNull(),
    pricingModel: pricingModelEnum("pricing_model").notNull(),
    fixedPriceMinor: bigint("fixed_price_minor", { mode: "number" }),
    marketIndexId: uuid("market_index_id"),
    spreadMinor: bigint("spread_minor", { mode: "number" })
      .notNull()
      .default(0),
    currency: text("currency").notNull().default("USD"),
    contractedQuantity: numeric("contracted_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    quantityUnit: text("quantity_unit").notNull(),
    referenceCondition: text("reference_condition").notNull(),
    status: contractStatusEnum("status").notNull().default("ACTIVE"),
    validFrom: timestamp("valid_from", { withTimezone: true }).notNull(),
    validTo: timestamp("valid_to", { withTimezone: true }).notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_contracts_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_contracts_ws_num").on(
      table.workspaceId,
      table.contractNumber
    ),
    foreignKey({
      columns: [table.workspaceId, table.counterpartyId],
      foreignColumns: [counterparties.workspaceId, counterparties.id],
      name: "fk_contracts_cp_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.marketIndexId],
      foreignColumns: [marketIndices.workspaceId, marketIndices.id],
      name: "fk_contracts_idx_ws",
    }),
    check(
      "chk_contracts_vals",
      sql`${table.contractedQuantity} > 0 AND ${table.validTo} > ${table.validFrom}`
    ),
  ]
);

export const trades = pgTable(
  "trades",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    contractId: uuid("contract_id").notNull(),
    counterpartyId: uuid("counterparty_id").notNull(),
    tradeNumber: text("trade_number").notNull(),
    commodity: commodityEnum("commodity").notNull(),
    side: tradeSideEnum("side").notNull(),
    pricingModel: pricingModelEnum("pricing_model").notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
    quantity: numeric("quantity", { precision: 18, scale: 4 }).notNull(),
    quantityUnit: text("quantity_unit").notNull(),
    notionalMinor: bigint("notional_minor", { mode: "number" }).notNull(),
    deliveryWindowStart: timestamp("delivery_window_start", {
      withTimezone: true,
    }).notNull(),
    deliveryWindowEnd: timestamp("delivery_window_end", {
      withTimezone: true,
    }).notNull(),
    status: tradeStatusEnum("status").notNull().default("PENDING_APPROVAL"),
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
    unique("uq_trades_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_trades_ws_num").on(table.workspaceId, table.tradeNumber),
    index("idx_trades_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.contractId],
      foreignColumns: [contracts.workspaceId, contracts.id],
      name: "fk_trades_contract_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.counterpartyId],
      foreignColumns: [counterparties.workspaceId, counterparties.id],
      name: "fk_trades_cp_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.requesterActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_trades_req_actor_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.approverActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_trades_app_actor_ws",
    }),
    check(
      "chk_trades_sod",
      sql`${table.approverActorId} IS NULL OR ${table.approverActorId} <> ${table.requesterActorId}`
    ),
    check(
      "chk_trades_vals",
      sql`${table.unitPriceMinor} > 0 AND ${table.quantity} > 0 AND ${table.notionalMinor} >= 0 AND ${table.deliveryWindowEnd} > ${table.deliveryWindowStart}`
    ),
  ]
);

export const schedules = pgTable(
  "schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    tradeId: uuid("trade_id").notNull(),
    scheduleNumber: text("schedule_number").notNull(),
    sourceEntityType: scheduleSourceTypeEnum("source_entity_type").notNull(),
    sourceEntityId: uuid("source_entity_id").notNull(),
    scheduledQuantity: numeric("scheduled_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    deliveredQuantity: numeric("delivered_quantity", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    deviationQuantity: numeric("deviation_quantity", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    quantityUnit: text("quantity_unit").notNull(),
    deliveryWindowStart: timestamp("delivery_window_start", {
      withTimezone: true,
    }).notNull(),
    deliveryWindowEnd: timestamp("delivery_window_end", {
      withTimezone: true,
    }).notNull(),
    status: scheduleStatusEnum("status").notNull().default("SCHEDULED"),
    powerReservationId: uuid("power_reservation_id"),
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
    unique("uq_schedules_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_schedules_ws_num").on(
      table.workspaceId,
      table.scheduleNumber
    ),
    index("idx_schedules_ws_trade").on(table.workspaceId, table.tradeId),
    foreignKey({
      columns: [table.workspaceId, table.tradeId],
      foreignColumns: [trades.workspaceId, trades.id],
      name: "fk_schedules_trade_ws",
    }),
    check(
      "chk_schedules_vals",
      sql`${table.scheduledQuantity} > 0 AND ${table.deliveredQuantity} >= 0 AND ${table.deliveryWindowEnd} > ${table.deliveryWindowStart}`
    ),
  ]
);