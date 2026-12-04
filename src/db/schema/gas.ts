import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { facilities } from "./assets";
import { actors, workspaces } from "./platform";

export const gasMovementTypeEnum = pgEnum("gas_movement_type", [
  "PRODUCTION",
  "RECEIPT",
  "DELIVERY",
  "ADJUSTMENT",
]);

export const gasStreams = pgTable(
  "gas_streams",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    facilityId: uuid("facility_id").notNull(),
    code: text("code").notNull(),
    name: text("name").notNull(),
    referenceTempC: numeric("reference_temp_c", { precision: 6, scale: 2 })
      .notNull()
      .default("15.00"),
    referencePressureKpa: numeric("reference_pressure_kpa", {
      precision: 8,
      scale: 3,
    })
      .notNull()
      .default("101.325"),
    moistureState: text("moisture_state").notNull().default("DRY"),
    pcsHhvMjPerSm3: numeric("pcs_hhv_mj_per_sm3", {
      precision: 10,
      scale: 4,
    }).notNull(),
    compositionJson: jsonb("composition_json")
      .$type<Record<string, number>>()
      .notNull(),
    physicalVolumeSm3: numeric("physical_volume_sm3", {
      precision: 18,
      scale: 4,
    }).notNull(),
    reservedVolumeSm3: numeric("reserved_volume_sm3", {
      precision: 18,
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
    unique("uq_gas_streams_ws_id").on(table.workspaceId, table.id),
    uniqueIndex("uq_gas_streams_ws_code").on(table.workspaceId, table.code),
    foreignKey({
      columns: [table.workspaceId, table.facilityId],
      foreignColumns: [facilities.workspaceId, facilities.id],
      name: "fk_gas_streams_fac_ws",
    }),
    check(
      "chk_gas_streams_vol",
      sql`${table.physicalVolumeSm3} >= 0 AND ${table.reservedVolumeSm3} >= 0 AND ${table.reservedVolumeSm3} <= ${table.physicalVolumeSm3} AND ${table.pcsHhvMjPerSm3} > 0`
    ),
  ]
);

export const gasMovements = pgTable(
  "gas_movements",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => workspaces.id, { onDelete: "cascade" }),
    gasStreamId: uuid("gas_stream_id").notNull(),
    movementType: gasMovementTypeEnum("movement_type").notNull(),
    volumeSm3: numeric("volume_sm3", { precision: 18, scale: 4 }).notNull(),
    pcsHhvMjPerSm3: numeric("pcs_hhv_mj_per_sm3", {
      precision: 10,
      scale: 4,
    }).notNull(),
    energyMj: numeric("energy_mj", { precision: 20, scale: 4 }).notNull(),
    energyMmbtu: numeric("energy_mmbtu", { precision: 18, scale: 6 }).notNull(),
    sourceRef: text("source_ref").notNull(),
    actorId: uuid("actor_id").notNull(),
    simulatedAt: timestamp("simulated_at", { withTimezone: true }).notNull(),
    recordedAt: timestamp("recorded_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("idx_gas_mov_ws_stream_sim").on(
      table.workspaceId,
      table.gasStreamId,
      table.simulatedAt
    ),
    foreignKey({
      columns: [table.workspaceId, table.gasStreamId],
      foreignColumns: [gasStreams.workspaceId, gasStreams.id],
      name: "fk_gas_mov_stream_ws",
    }),
    foreignKey({
      columns: [table.workspaceId, table.actorId],
      foreignColumns: [actors.workspaceId, actors.id],
      name: "fk_gas_mov_actor_ws",
    }),
    check(
      "chk_gas_mov_pos",
      sql`${table.volumeSm3} > 0 AND ${table.pcsHhvMjPerSm3} > 0 AND ${table.energyMj} > 0 AND ${table.energyMmbtu} > 0`
    ),
  ]
);