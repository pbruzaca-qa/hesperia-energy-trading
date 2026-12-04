import { sql } from "drizzle-orm";
import {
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
import { assets, facilities } from "./assets";
import { actors, workspaces } from "./platform";

export const powerTechnologyEnum = pgEnum("power_technology_type", [
  "THERMAL_GAS",
  "THERMAL_OIL",
  "HYDRO",
  "WIND",
  "SOLAR",
]);

export const powerReservationStatusEnum = pgEnum("power_reservation_status", [
  "ACTIVE",
  "RELEASED",
  "CANCELLED",
]);

export const powerUnits = pgTable(
  "power_units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    primaryAssetId: uuid("primary_asset_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    technologyType: powerTechnologyEnum("technology_type").notNull(),
    installedCapacityMw: numeric("installed_capacity_mw", {
      precision: 12,
      scale: 4,
    }).notNull(),
    availableCapacityMw: numeric("available_capacity_mw", {
      precision: 12,
      scale: 4,
    }).notNull(),
    currentOutputMw: numeric("current_output_mw", {
      precision: 12,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_power_units_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_power_units_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_power_units_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.primaryAssetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_power_units_asset_ws",
    }),
    check(
      "chk_power_units_cap",
      sql`${table.installedCapacityMw} > 0 AND ${table.availableCapacityMw} >= 0 AND ${table.availableCapacityMw} <= ${table.installedCapacityMw} AND ${table.currentOutputMw} >= 0 AND ${table.currentOutputMw} <= ${table.availableCapacityMw}`
    ),
  ]
);

export const powerGenerationRecords = pgTable(
  "power_generation_records",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    powerUnitId: uuid("power_unit_id").notNull(),
    periodStart: timestamp("period_start", { withTimezone: true }).notNull(),
    periodEnd: timestamp("period_end", { withTimezone: true }).notNull(),
    operatingHours: numeric("operating_hours", {
      precision: 10,
      scale: 4,
    }).notNull(),
    energyGeneratedMwh: numeric("energy_generated_mwh", {
      precision: 18,
      scale: 4,
    }).notNull(),
    thermalInputMwh: numeric("thermal_input_mwh", {
      precision: 18,
      scale: 4,
    }),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_power_gen_ws_unit_sim").on(
      table.workspaceId,
      table.powerUnitId,
      table.simulatedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.powerUnitId],
      foreignColumns: [powerUnits.workspaceId, powerUnits.id],
      name: "fk_power_gen_unit_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_power_gen_actor_ws",
    }),
    check(
      "chk_power_gen_vals",
      sql`${table.operatingHours} > 0 AND ${table.energyGeneratedMwh} >= 0 AND (${table.thermalInputMwh} IS NULL OR ${table.thermalInputMwh} > 0) AND ${table.periodEnd} > ${table.periodStart}`
    ),
  ]
);

export const powerCapacityReservations = pgTable(
  "power_capacity_reservations",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    powerUnitId: uuid("power_unit_id").notNull(),
    referenceCode: text("reference_code").notNull(),
    reservedMw: numeric("reserved_mw", { precision: 12, scale: 4 }).notNull(),
    reservedMwh: numeric("reserved_mwh", { precision: 18, scale: 4 }).notNull(),
    windowStart: timestamp("window_start", { withTimezone: true }).notNull(),
    windowEnd: timestamp("window_end", { withTimezone: true }).notNull(),
    status: powerReservationStatusEnum("status").notNull().default("ACTIVE"),
    actorId: uuid("actor_id").notNull(),
    version: integer("version").notNull().default(1),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_power_res_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_power_res_ws_code").on(
      table.workspaceId,
      table.referenceCode
    ),
    index("idx_power_res_ws_unit_win").on(
      table.workspaceId,
      table.powerUnitId,
      table.status,
      table.windowStart,
      table.windowEnd
    ),
    foreignKey({
      columns: [table.workspaceId, table.powerUnitId],
      foreignColumns: [powerUnits.workspaceId, powerUnits.id],
      name: "fk_power_res_unit_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_power_res_actor_ws",
    }),
    check(
      "chk_power_res_vals",
      sql`${table.reservedMw} > 0 AND ${table.reservedMwh} > 0 AND ${table.windowEnd} > ${table.windowStart}`
    ),
  ]
);