import { eq, sql } from "drizzle-orm";
import type { HesperiaTransaction } from "@/db";
import {
  actors,
  alarmEvents,
  alarms,
  assetAvailabilityEvents,
  assets,
  departments,
  facilities,
  idempotencyRecords,
  oilProductionUnits,
  qaFaultConfigs,
  rolePermissions,
  roles,
  telemetryPoints,
  telemetryReadings,
  workOrders,
  workspaces,
  workspaceTemporalEvents,
} from "@/db/schema";

export const BASELINE_MONTHLY_VIBRATION_MM_S = [
  "2.150000",
  "2.210000",
  "2.180000",
  "2.290000",
  "2.340000",
  "2.310000",
  "2.400000",
  "2.380000",
  "2.420000",
  "2.450000",
  "2.470000",
  "2.490000",
] as const;

export const BASELINE_CODES = {
  DEFAULT_ACTOR_EMPLOYEE_CODE: "ACT-OPS-01",
  FACILITY_CODE: "FAC-NORTE-01",
  ASSET_CODE: "AST-COMP-01",
  TELEMETRY_TAG: "TAG-COMP01-VIB",
  OIL_UNIT_CODE: "OPU-NORTE-01",
} as const;

export type SeededWorkspaceSummary = {
  workspaceId: string;
  defaultActorId: string;
  facilityId: string;
  primaryAssetId: string;
  telemetryPointId: string;
  oilProductionUnitId: string;
  baselineReadingCount: number;
};

function subtractUtcMonths(anchor: Date, monthsBack: number): Date {
  const year = anchor.getUTCFullYear();
  const month = anchor.getUTCMonth() - monthsBack;
  const day = Math.min(anchor.getUTCDate(), 28);
  return new Date(
    Date.UTC(
      year,
      month,
      day,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      0,
      0
    )
  );
}

async function ensureOrganizationSeed(
  tx: HesperiaTransaction,
  workspaceId: string
): Promise<{ defaultActorId: string }> {
  const existingActors = await tx
    .select()
    .from(actors)
    .where(eq(actors.workspaceId, workspaceId));

  const existingDefault = existingActors.find(
    (a) => a.employeeCode === BASELINE_CODES.DEFAULT_ACTOR_EMPLOYEE_CODE
  );

  if (existingDefault) {
    return { defaultActorId: existingDefault.id };
  }

  const insertedDepartments = await tx
    .insert(departments)
    .values([
      {
        workspaceId,
        code: "OPS",
        name: "Operations & Production",
      },
      {
        workspaceId,
        code: "MAINT",
        name: "Asset Management & Maintenance",
      },
      {
        workspaceId,
        code: "QA",
        name: "Quality Assurance & Governance",
      },
    ])
    .returning();

  const deptByCode = new Map(insertedDepartments.map((d) => [d.code, d.id]));
  const opsDeptId = deptByCode.get("OPS");
  const maintDeptId = deptByCode.get("MAINT");
  const qaDeptId = deptByCode.get("QA");

  if (!opsDeptId || !maintDeptId || !qaDeptId) {
    throw new Error("Failed to seed baseline departments.");
  }

  const insertedRoles = await tx
    .insert(roles)
    .values([
      {
        workspaceId,
        code: "OPS_ENGINEER",
        name: "Field Operations Engineer",
        approvalLimitMinor: 0,
        maxCriticalityLevel: 2,
      },
      {
        workspaceId,
        code: "MAINT_SUPERVISOR",
        name: "Maintenance Reliability Supervisor",
        approvalLimitMinor: 5_000_000,
        maxCriticalityLevel: 4,
      },
      {
        workspaceId,
        code: "WORKSPACE_ADMIN",
        name: "Operations Control Administrator",
        approvalLimitMinor: 10_000_000,
        maxCriticalityLevel: 4,
      },
      {
        workspaceId,
        code: "AUDITOR_READONLY",
        name: "Internal QA & Compliance Auditor",
        approvalLimitMinor: 0,
        maxCriticalityLevel: 1,
      },
    ])
    .returning();

  const roleByCode = new Map(insertedRoles.map((r) => [r.code, r.id]));
  const opsRoleId = roleByCode.get("OPS_ENGINEER");
  const maintRoleId = roleByCode.get("MAINT_SUPERVISOR");
  const adminRoleId = roleByCode.get("WORKSPACE_ADMIN");
  const auditorRoleId = roleByCode.get("AUDITOR_READONLY");

  if (!opsRoleId || !maintRoleId || !adminRoleId || !auditorRoleId) {
    throw new Error("Failed to seed baseline roles.");
  }

  await tx.insert(rolePermissions).values([
    { workspaceId, roleId: opsRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: opsRoleId, permissionCode: "telemetry:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "alarm:acknowledge" },
    { workspaceId, roleId: opsRoleId, permissionCode: "alarm:clear" },
    { workspaceId, roleId: opsRoleId, permissionCode: "work_order:create" },
    { workspaceId, roleId: opsRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: maintRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:approve" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:reject" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:execute" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:complete" },
    { workspaceId, roleId: maintRoleId, permissionCode: "availability:manage" },
    { workspaceId, roleId: maintRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: adminRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "workspace:reset" },
    { workspaceId, roleId: adminRoleId, permissionCode: "qa_lab:configure" },
    { workspaceId, roleId: adminRoleId, permissionCode: "audit:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: auditorRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "audit:read" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "actor:switch" },
  ]);

  const insertedActors = await tx
    .insert(actors)
    .values([
      {
        workspaceId,
        departmentId: opsDeptId,
        roleId: opsRoleId,
        employeeCode: BASELINE_CODES.DEFAULT_ACTOR_EMPLOYEE_CODE,
        displayName: "Clara Mendes",
        jobTitle: "Senior Field Operations Engineer",
      },
      {
        workspaceId,
        departmentId: maintDeptId,
        roleId: maintRoleId,
        employeeCode: "ACT-MNT-01",
        displayName: "Henrique Vale",
        jobTitle: "Maintenance Reliability Supervisor",
      },
      {
        workspaceId,
        departmentId: qaDeptId,
        roleId: adminRoleId,
        employeeCode: "ACT-ADM-01",
        displayName: "Sofia Alencar",
        jobTitle: "Operations Control Administrator",
      },
      {
        workspaceId,
        departmentId: qaDeptId,
        roleId: auditorRoleId,
        employeeCode: "ACT-AUD-01",
        displayName: "Mateus Duarte",
        jobTitle: "Internal QA & Compliance Auditor",
      },
    ])
    .returning();

  const defaultActor = insertedActors.find(
    (a) => a.employeeCode === BASELINE_CODES.DEFAULT_ACTOR_EMPLOYEE_CODE
  );
  if (!defaultActor) {
    throw new Error("Failed to seed default actor.");
  }

  return { defaultActorId: defaultActor.id };
}

export async function seedWorkspaceBaseline(
  tx: HesperiaTransaction,
  params: {
    workspaceId: string;
    simulatedNow: Date;
  }
): Promise<SeededWorkspaceSummary> {
  const { workspaceId, simulatedNow } = params;

  const { defaultActorId } = await ensureOrganizationSeed(tx, workspaceId);

  const [facility] = await tx
    .insert(facilities)
    .values({
      workspaceId,
      code: BASELINE_CODES.FACILITY_CODE,
      name: "Norte Offshore Production Complex",
      facilityType: "OIL_PRODUCTION",
      location: "Atlantic Basin — Sector B4",
    })
    .returning();

  if (!facility) {
    throw new Error("Failed to seed baseline facility.");
  }

  const [asset] = await tx
    .insert(assets)
    .values({
      workspaceId,
      facilityId: facility.id,
      code: BASELINE_CODES.ASSET_CODE,
      name: "Main Gas Lift Compressor K-101",
      assetClass: "ROTATING_EQUIPMENT",
      criticality: "CRITICAL",
      operationalStatus: "OPERATIONAL",
      availabilityPct: "100.0000",
    })
    .returning();

  if (!asset) {
    throw new Error("Failed to seed baseline critical asset.");
  }

  const [telemetryPoint] = await tx
    .insert(telemetryPoints)
    .values({
      workspaceId,
      assetId: asset.id,
      tag: BASELINE_CODES.TELEMETRY_TAG,
      variableName: "Compressor K-101 Bearing Vibration",
      unit: "mm/s",
      minNormal: "0.500000",
      maxNormal: "4.500000",
      criticalThreshold: "7.500000",
    })
    .returning();

  if (!telemetryPoint) {
    throw new Error("Failed to seed baseline telemetry point.");
  }

  const baselineReadings = BASELINE_MONTHLY_VIBRATION_MM_S.map((val, idx) => {
    const monthsBack = BASELINE_MONTHLY_VIBRATION_MM_S.length - idx;
    return {
      workspaceId,
      telemetryPointId: telemetryPoint.id,
      value: val,
      unit: "mm/s",
      quality: "NORMAL" as const,
      sourceRef: "BASELINE_SEEDER_12M",
      simulatedAt: subtractUtcMonths(simulatedNow, monthsBack),
    };
  });

  await tx.insert(telemetryReadings).values(baselineReadings);

  const [oilUnit] = await tx
    .insert(oilProductionUnits)
    .values({
      workspaceId,
      facilityId: facility.id,
      primaryAssetId: asset.id,
      code: BASELINE_CODES.OIL_UNIT_CODE,
      name: "Norte Crude Processing Train A",
      nominalCapacityBpd: "50000.0000",
      availableCapacityBpd: "50000.0000",
      realizedProductionBpd: "42500.0000",
      referenceTempC: "15.00",
    })
    .returning();

  if (!oilUnit) {
    throw new Error("Failed to seed baseline oil production unit.");
  }

  await tx.insert(qaFaultConfigs).values({
    workspaceId,
    injectHttpStatus: null,
    targetRoutePattern: null,
    bypassClientValidation: false,
    disableIdempotency: false,
    staleBalanceSimulation: false,
  });

  return {
    workspaceId,
    defaultActorId,
    facilityId: facility.id,
    primaryAssetId: asset.id,
    telemetryPointId: telemetryPoint.id,
    oilProductionUnitId: oilUnit.id,
    baselineReadingCount: baselineReadings.length,
  };
}

/**
 * Resets operational workspace state to the 12-month baseline inside an ACID
 * transaction while preserving all prior audit_logs and active org/session links.
 */
export async function resetWorkspaceOperationalData(
  tx: HesperiaTransaction,
  params: {
    workspaceId: string;
    nextResetEpoch: number;
    nextSimulatedNow: Date;
  }
): Promise<SeededWorkspaceSummary> {
  const { workspaceId, nextResetEpoch, nextSimulatedNow } = params;

  await tx
    .update(workspaces)
    .set({
      resetEpoch: nextResetEpoch,
      simulatedNow: nextSimulatedNow,
      exploratoryModeEnabled: false,
      exploratorySeed: null,
      version: sql`${workspaces.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, workspaceId));

  await tx
    .delete(oilProductionUnits)
    .where(eq(oilProductionUnits.workspaceId, workspaceId));
  await tx
    .delete(assetAvailabilityEvents)
    .where(eq(assetAvailabilityEvents.workspaceId, workspaceId));
  await tx.delete(workOrders).where(eq(workOrders.workspaceId, workspaceId));
  await tx.delete(alarmEvents).where(eq(alarmEvents.workspaceId, workspaceId));
  await tx.delete(alarms).where(eq(alarms.workspaceId, workspaceId));
  await tx
    .delete(telemetryReadings)
    .where(eq(telemetryReadings.workspaceId, workspaceId));
  await tx
    .delete(telemetryPoints)
    .where(eq(telemetryPoints.workspaceId, workspaceId));
  await tx.delete(assets).where(eq(assets.workspaceId, workspaceId));
  await tx.delete(facilities).where(eq(facilities.workspaceId, workspaceId));
  await tx
    .delete(workspaceTemporalEvents)
    .where(eq(workspaceTemporalEvents.workspaceId, workspaceId));
  await tx
    .delete(idempotencyRecords)
    .where(eq(idempotencyRecords.workspaceId, workspaceId));
  await tx
    .delete(qaFaultConfigs)
    .where(eq(qaFaultConfigs.workspaceId, workspaceId));

  return seedWorkspaceBaseline(tx, {
    workspaceId,
    simulatedNow: nextSimulatedNow,
  });
}