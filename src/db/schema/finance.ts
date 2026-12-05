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
import { actors, departments, workspaces } from "./platform";
import { counterparties, schedules, trades } from "./trading";

export const accountTypeEnum = pgEnum("account_type", [
  "ASSET",
  "LIABILITY",
  "EQUITY",
  "REVENUE",
  "EXPENSE",
]);

export const normalBalanceEnum = pgEnum("normal_balance", ["DEBIT", "CREDIT"]);

export const settlementStatusEnum = pgEnum("settlement_status", [
  "DRAFT",
  "FINALIZED",
  "CANCELLED",
]);

export const invoiceDirectionEnum = pgEnum("invoice_direction", ["AR", "AP"]);

export const invoiceStatusEnum = pgEnum("invoice_status", [
  "DRAFT",
  "ISSUED",
  "PARTIALLY_PAID",
  "PAID",
  "CANCELLED",
]);

export const paymentDirectionEnum = pgEnum("payment_direction", [
  "INBOUND",
  "OUTBOUND",
]);

export const paymentStatusEnum = pgEnum("payment_status", [
  "POSTED",
  "REVERSED",
]);

export const fxRates = pgTable(
  "fx_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    baseCurrency: text("base_currency").notNull(),
    quoteCurrency: text("quote_currency").notNull(),
    rate: numeric("rate", { precision: 18, scale: 8 }).notNull(),
    effectiveAt: timestamp("effective_at", { withTimezone: true }).notNull(),
    sourceRef: text("source_ref").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_fx_rates_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_fx_rates_ws_pair").on(
      table.workspaceId,
      table.baseCurrency,
      table.quoteCurrency
    ),
    check("chk_fx_rates_pos", sql`${table.rate} > 0`),
  ]
);

export const chartOfAccounts = pgTable(
  "chart_of_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    accountType: accountTypeEnum("account_type").notNull(),
    normalBalance: normalBalanceEnum("normal_balance").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_coa_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_coa_ws_code").on(table.workspaceId, table.code),
  ]
);

export const costCenters = pgTable(
  "cost_centers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    departmentId: uuid("department_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_cc_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_cc_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.departmentId],
      foreignColumns: [departments.workspaceId, departments.id],
      name: "fk_cc_dept_ws",
    }),
  ]
);

export const budgets = pgTable(
  "budgets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    costCenterId: uuid("cost_center_id").notNull(),
    accountId: uuid("account_id").notNull(),
    fiscalYear: integer("fiscal_year").notNull(),
    currency: text("currency").notNull().default("USD"),
    allocatedMinor: bigint("allocated_minor", { mode: "number" }).notNull(),
    committedMinor: bigint("committed_minor", { mode: "number" })
      .notNull()
      .default(0),
    actualMinor: bigint("actual_minor", { mode: "number" })
      .notNull()
      .default(0),
    version: integer("version").notNull().default(1),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_budgets_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_budgets_ws_cc_acc_yr").on(
      table.workspaceId,
      table.costCenterId,
      table.accountId,
      table.fiscalYear
    ),
    foreignKey({
      columns: [table.workspaceId, table.costCenterId],
      foreignColumns: [costCenters.workspaceId, costCenters.id],
      name: "fk_budgets_cc_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.accountId],
      foreignColumns: [chartOfAccounts.workspaceId, chartOfAccounts.id],
      name: "fk_budgets_acc_ws",
    }),
    check(
      "chk_budgets_non_neg",
      sql`${table.allocatedMinor} >= 0 AND ${table.committedMinor} >= 0 AND ${table.actualMinor} >= 0`
    ),
  ]
);

export const settlements = pgTable(
  "settlements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    settlementNumber: text("settlement_number").notNull(),
    tradeId: uuid("trade_id").notNull(),
    scheduleId: uuid("schedule_id").notNull(),
    counterpartyId: uuid("counterparty_id").notNull(),
    settledQuantity: numeric("settled_quantity", {
      precision: 18,
      scale: 4,
    }).notNull(),
    unitPriceMinor: bigint("unit_price_minor", { mode: "number" }).notNull(),
    grossAmountMinor: bigint("gross_amount_minor", { mode: "number" }).notNull(),
    adjustmentMinor: bigint("adjustment_minor", { mode: "number" })
      .notNull()
      .default(0),
    netAmountMinor: bigint("net_amount_minor", { mode: "number" }).notNull(),
    currency: text("currency").notNull().default("USD"),
    status: settlementStatusEnum("status").notNull().default("DRAFT"),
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
    unique("uq_settlements_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_settlements_ws_num").on(
      table.workspaceId,
      table.settlementNumber
    ),
    index("idx_settlements_ws_sched").on(table.workspaceId, table.scheduleId),
    foreignKey({
      columns: [table.workspaceId, table.tradeId],
      foreignColumns: [trades.workspaceId, trades.id],
      name: "fk_settlements_trade_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.scheduleId],
      foreignColumns: [schedules.workspaceId, schedules.id],
      name: "fk_settlements_sched_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.counterpartyId],
      foreignColumns: [counterparties.workspaceId, counterparties.id],
      name: "fk_settlements_cp_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_settlements_actor_ws",
    }),
    check(
      "chk_settlements_vals",
      sql`${table.settledQuantity} > 0 AND ${table.unitPriceMinor} > 0 AND ${table.grossAmountMinor} > 0 AND ${table.netAmountMinor} > 0`
    ),
  ]
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    invoiceNumber: text("invoice_number").notNull(),
    settlementId: uuid("settlement_id").notNull(),
    counterpartyId: uuid("counterparty_id").notNull(),
    costCenterId: uuid("cost_center_id").notNull(),
    direction: invoiceDirectionEnum("direction").notNull(),
    originalCurrency: text("original_currency").notNull(),
    originalAmountMinor: bigint("original_amount_minor", {
      mode: "number",
    }).notNull(),
    reportingCurrency: text("reporting_currency").notNull().default("USD"),
    fxRateApplied: numeric("fx_rate_applied", { precision: 18, scale: 8 })
      .notNull()
      .default("1.00000000"),
    reportingAmountMinor: bigint("reporting_amount_minor", {
      mode: "number",
    }).notNull(),
    paidAmountMinor: bigint("paid_amount_minor", { mode: "number" })
      .notNull()
      .default(0),
    dueAt: timestamp("due_at", { withTimezone: true }).notNull(),
    status: invoiceStatusEnum("status").notNull().default("DRAFT"),
    requesterActorId: uuid("requester_actor_id").notNull(),
    approverActorId: uuid("approver_actor_id"),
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
    unique("uq_invoices_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_invoices_ws_num").on(
      table.workspaceId,
      table.invoiceNumber
    ),
    index("idx_invoices_ws_status").on(table.workspaceId, table.status),
    foreignKey({
      columns: [table.workspaceId, table.settlementId],
      foreignColumns: [settlements.workspaceId, settlements.id],
      name: "fk_invoices_sett_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.counterpartyId],
      foreignColumns: [counterparties.workspaceId, counterparties.id],
      name: "fk_invoices_cp_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.costCenterId],
      foreignColumns: [costCenters.workspaceId, costCenters.id],
      name: "fk_invoices_cc_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.requesterActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_invoices_req_actor_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.approverActorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_invoices_app_actor_ws",
    }),
    check(
      "chk_invoices_sod",
      sql`${table.approverActorId} IS NULL OR ${table.approverActorId} <> ${table.requesterActorId}`
    ),
    check(
      "chk_invoices_amounts",
      sql`${table.originalAmountMinor} > 0 AND ${table.reportingAmountMinor} > 0 AND ${table.paidAmountMinor} >= 0 AND ${table.paidAmountMinor} <= ${table.originalAmountMinor}`
    ),
  ]
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    paymentNumber: text("payment_number").notNull(),
    invoiceId: uuid("invoice_id").notNull(),
    counterpartyId: uuid("counterparty_id").notNull(),
    direction: paymentDirectionEnum("direction").notNull(),
    currency: text("currency").notNull(),
    amountMinor: bigint("amount_minor", { mode: "number" }).notNull(),
    fxRateApplied: numeric("fx_rate_applied", { precision: 18, scale: 8 })
      .notNull()
      .default("1.00000000"),
    reportingAmountMinor: bigint("reporting_amount_minor", {
      mode: "number",
    }).notNull(),
    status: paymentStatusEnum("status").notNull().default("POSTED"),
    sourceRef: text("source_ref").notNull(),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_payments_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_payments_ws_num").on(
      table.workspaceId,
      table.paymentNumber
    ),
    index("idx_payments_ws_inv").on(table.workspaceId, table.invoiceId),
    foreignKey({
      columns: [table.workspaceId, table.invoiceId],
      foreignColumns: [invoices.workspaceId, invoices.id],
      name: "fk_payments_inv_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.counterpartyId],
      foreignColumns: [counterparties.workspaceId, counterparties.id],
      name: "fk_payments_cp_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_payments_actor_ws",
    }),
    check(
      "chk_payments_pos",
      sql`${table.amountMinor} > 0 AND ${table.reportingAmountMinor} > 0`
    ),
  ]
);

export const journalEntries = pgTable(
  "journal_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    entryNumber: text("entry_number").notNull(),
    sourceEntityType: text("source_entity_type").notNull(),
    sourceEntityId: uuid("source_entity_id").notNull(),
    description: text("description").notNull(),
    reportingCurrency: text("reporting_currency").notNull().default("USD"),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_je_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_je_ws_num").on(table.workspaceId, table.entryNumber),
    index("idx_je_ws_source").on(
      table.workspaceId,
      table.sourceEntityType,
      table.sourceEntityId
    ),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_je_actor_ws",
    }),
  ]
);

export const journalLines = pgTable(
  "journal_lines",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    journalEntryId: uuid("journal_entry_id").notNull(),
    accountId: uuid("account_id").notNull(),
    costCenterId: uuid("cost_center_id").notNull(),
    debitMinor: bigint("debit_minor", { mode: "number" }).notNull().default(0),
    creditMinor: bigint("credit_minor", { mode: "number" })
      .notNull()
      .default(0),
    originalCurrency: text("original_currency").notNull(),
    originalAmountMinor: bigint("original_amount_minor", {
      mode: "number",
    }).notNull(),
    fxRateApplied: numeric("fx_rate_applied", { precision: 18, scale: 8 })
      .notNull()
      .default("1.00000000"),
  },
  (table) => [
    index("idx_jl_ws_je").on(table.workspaceId, table.journalEntryId),
    foreignKey({
      columns: [table.workspaceId, table.journalEntryId],
      foreignColumns: [journalEntries.workspaceId, journalEntries.id],
      name: "fk_jl_je_ws",
    }).onDelete("cascade"),
    foreignKey({
      columns: [table.workspaceId, table.accountId],
      foreignColumns: [chartOfAccounts.workspaceId, chartOfAccounts.id],
      name: "fk_jl_acc_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.costCenterId],
      foreignColumns: [costCenters.workspaceId, costCenters.id],
      name: "fk_jl_cc_ws",
    }),
    check(
      "chk_jl_dc",
      sql`${table.debitMinor} >= 0 AND ${table.creditMinor} >= 0 AND (${table.debitMinor} > 0 OR ${table.creditMinor} > 0) AND NOT (${table.debitMinor} > 0 AND ${table.creditMinor} > 0)`
    ),
  ]
);