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

export const oilApiClassEnum = pgEnum("oil_api_class", [
  "LIGHT",
  "MEDIUM",
  "HEAVY",
  "EXTRA_HEAVY",
]);

export const oilMovementTypeEnum = pgEnum("oil_movement_type", [
  "RECEIPT",
  "PRODUCTION",
  "DELIVERY",
  "ADJUSTMENT",
]);

export const oilVolumeUnitEnum = pgEnum("oil_volume_unit", ["bbl", "m3"]);

export const oilTempRefEnum = pgEnum("oil_temp_ref", ["15C", "60F"]);

export const oilProductionUnits = pgTable(
  "oil_production_units",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    primaryAssetId: uuid("primary_asset_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    nominalCapacityBpd: numeric("nominal_capacity_bpd", {
      precision: 18,
      scale: 4,
    }).notNull(),
    availableCapacityBpd: numeric("available_capacity_bpd", {
      precision: 18,
      scale: 4,
    }).notNull(),
    realizedProductionBpd: numeric("realized_production_bpd", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    referenceTempC: numeric("reference_temp_c", { precision: 6, scale: 2 })
      .notNull()
      .default("15.00"),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_oil_units_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_oil_units_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_oil_units_fac_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.primaryAssetId],
      foreignColumns: [assets.workspaceId, assets.id],
      name: "fk_oil_units_asset_ws",
    }),
    check(
      "chk_oil_units_cap",
      sql`${table.nominalCapacityBpd} >= 0 AND ${table.availableCapacityBpd} >= 0 AND ${table.availableCapacityBpd} <= ${table.nominalCapacityBpd} AND ${table.realizedProductionBpd} >= 0 AND ${table.realizedProductionBpd} <= ${table.nominalCapacityBpd}`
    ),
  ]
);

export const oilTanks = pgTable(
  "oil_tanks",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    referenceTemp: oilTempRefEnum("reference_temp").notNull().default("15C"),
    capacityBbl: numeric("capacity_bbl", { precision: 18, scale: 4 }).notNull(),
    physicalVolumeBbl: numeric("physical_volume_bbl", {
      precision: 18,
      scale: 4,
    }).notNull(),
    reservedVolumeBbl: numeric("reserved_volume_bbl", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0.0000"),
    apiGravity: numeric("api_gravity", { precision: 6, scale: 2 }).notNull(),
    densityKgM3: numeric("density_kg_m3", { precision: 8, scale: 3 }).notNull(),
    apiClassification: oilApiClassEnum("api_classification").notNull(),
    version: integer("version").notNull().default(1),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    unique("uq_oil_tanks_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_oil_tanks_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_oil_tanks_fac_ws",
    }),
    check(
      "chk_oil_tanks_vol",
      sql`${table.capacityBbl} > 0 AND ${table.physicalVolumeBbl} >= 0 AND ${table.physicalVolumeBbl} <= ${table.capacityBbl} AND ${table.reservedVolumeBbl} >= 0 AND ${table.reservedVolumeBbl} <= ${table.physicalVolumeBbl}`
    ),
  ]
);

export const oilMovements = pgTable(
  "oil_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    oilTankId: uuid("oil_tank_id").notNull(),
    movementType: oilMovementTypeEnum("movement_type").notNull(),
    observedVolume: numeric("observed_volume", {
      precision: 18,
      scale: 4,
    }).notNull(),
    observedUnit: oilVolumeUnitEnum("observed_unit").notNull(),
    observedTempC: numeric("observed_temp_c", {
      precision: 6,
      scale: 2,
    }).notNull(),
    apiGravity: numeric("api_gravity", { precision: 6, scale: 2 }).notNull(),
    densityKgM3: numeric("density_kg_m3", { precision: 8, scale: 3 }).notNull(),
    vcfFactor: numeric("vcf_factor", { precision: 10, scale: 6 }).notNull(),
    volume15cBbl: numeric("volume_15c_bbl", {
      precision: 18,
      scale: 4,
    }).notNull(),
    volume60fBbl: numeric("volume_60f_bbl", {
      precision: 18,
      scale: 4,
    }).notNull(),
    sourceRef: text("source_ref").notNull(),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_oil_mov_ws_tank_sim").on(
      table.workspaceId,
      table.oilTankId,
      table.simulatedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.oilTankId],
      foreignColumns: [oilTanks.workspaceId, oilTanks.id],
      name: "fk_oil_mov_tank_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_oil_mov_actor_ws",
    }),
    check(
      "chk_oil_mov_pos",
      sql`${table.observedVolume} > 0 AND ${table.vcfFactor} > 0 AND ${table.volume15cBbl} > 0 AND ${table.volume60fBbl} > 0`
    ),
  ]
);