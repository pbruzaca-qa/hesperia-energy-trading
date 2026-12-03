import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { assets, facilities } from "./assets";
import { workspaces } from "./platform";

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