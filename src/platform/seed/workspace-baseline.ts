import { eq, sql } from "drizzle-orm";
import type { HesperiaTransaction } from "@/db";
import {
  actors,
  alarmEvents,
  alarms,
  assetAvailabilityEvents,
  assets,
  budgets,
  chartOfAccounts,
  complianceObligations,
  contracts,
  costCenters,
  counterparties,
  departments,
  documentVersions,
  documents,
  facilities,
  fxRates,
  gasMovements,
  gasStreams,
  goodsReceipts,
  hseIncidents,
  idempotencyRecords,
  inspections,
  invoices,
  journalEntries,
  journalLines,
  marketIndices,
  oilMovements,
  oilProductionUnits,
  oilTanks,
  payments,
  powerCapacityReservations,
  powerGenerationRecords,
  powerUnits,
  preventivePlans,
  purchaseOrders,
  purchaseRequisitions,
  qaExecutions,
  qaFaultConfigs,
  riskAssessments,
  rolePermissions,
  roles,
  schedules,
  settlements,
  spareParts,
  suppliers,
  telemetryPoints,
  telemetryReadings,
  trades,
  workOrders,
  workspaces,
  workspaceTemporalEvents,
} from "@/db/schema";
import { computeDocumentChecksumSha256 } from "@/platform/precision-kernel";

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
  POWER_ASSET_CODE: "AST-TURB-01",
  TELEMETRY_TAG: "TAG-COMP01-VIB",
  OIL_UNIT_CODE: "OPU-NORTE-01",
  OIL_TANK_CODE: "TNK-NORTE-01",
  GAS_STREAM_CODE: "GAS-NORTE-01",
  POWER_UNIT_CODE: "PWR-NORTE-GT1",
  PREVENTIVE_PLAN_CODE: "PM-COMP01-90D",
} as const;

export type SeededWorkspaceSummary = {
  workspaceId: string;
  defaultActorId: string;
  facilityId: string;
  primaryAssetId: string;
  powerAssetId: string;
  telemetryPointId: string;
  oilProductionUnitId: string;
  oilTankId: string;
  gasStreamId: string;
  powerUnitId: string;
  preventivePlanId: string;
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

function addUtcDays(anchor: Date, days: number): Date {
  return new Date(anchor.getTime() + days * 24 * 3_600_000);
}

async function ensureOrganizationSeed(
  tx: HesperiaTransaction,
  workspaceId: string
): Promise<{
  defaultActorId: string;
  opsDeptId: string;
  maintDeptId: string;
}> {
  const existingActors = await tx
    .select()
    .from(actors)
    .where(eq(actors.workspaceId, workspaceId));

  const existingDefault = existingActors.find(
    (a) => a.employeeCode === BASELINE_CODES.DEFAULT_ACTOR_EMPLOYEE_CODE
  );

  if (existingDefault) {
    const existingDepts = await tx
      .select()
      .from(departments)
      .where(eq(departments.workspaceId, workspaceId));
    const opsDept = existingDepts.find((d) => d.code === "OPS");
    const maintDept = existingDepts.find((d) => d.code === "MAINT");
    if (!opsDept || !maintDept) {
      throw new Error("Existing baseline departments missing.");
    }
    return {
      defaultActorId: existingDefault.id,
      opsDeptId: opsDept.id,
      maintDeptId: maintDept.id,
    };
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
    { workspaceId, roleId: opsRoleId, permissionCode: "oil:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "gas:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "power:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "inspection:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "trade:create" },
    { workspaceId, roleId: opsRoleId, permissionCode: "schedule:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "finance:settle" },
    { workspaceId, roleId: opsRoleId, permissionCode: "invoice:create" },
    { workspaceId, roleId: opsRoleId, permissionCode: "supply_chain:pr_create" },
    { workspaceId, roleId: opsRoleId, permissionCode: "supply_chain:receive" },
    { workspaceId, roleId: opsRoleId, permissionCode: "governance:write" },
    { workspaceId, roleId: opsRoleId, permissionCode: "reports:read" },
    { workspaceId, roleId: opsRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: maintRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:approve" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:reject" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:execute" },
    { workspaceId, roleId: maintRoleId, permissionCode: "work_order:complete" },
    { workspaceId, roleId: maintRoleId, permissionCode: "availability:manage" },
    { workspaceId, roleId: maintRoleId, permissionCode: "inspection:write" },
    { workspaceId, roleId: maintRoleId, permissionCode: "preventive:manage" },
    {
      workspaceId,
      roleId: maintRoleId,
      permissionCode: "supply_chain:pr_approve",
    },
    { workspaceId, roleId: maintRoleId, permissionCode: "supply_chain:po_create" },
    { workspaceId, roleId: maintRoleId, permissionCode: "governance:write" },
    { workspaceId, roleId: maintRoleId, permissionCode: "reports:read" },
    { workspaceId, roleId: maintRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: adminRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "workspace:reset" },
    { workspaceId, roleId: adminRoleId, permissionCode: "time:advance" },
    { workspaceId, roleId: adminRoleId, permissionCode: "trade:approve" },
    { workspaceId, roleId: adminRoleId, permissionCode: "trade:reject" },
    { workspaceId, roleId: adminRoleId, permissionCode: "trade:deliver" },
    { workspaceId, roleId: adminRoleId, permissionCode: "market:write" },
    { workspaceId, roleId: adminRoleId, permissionCode: "invoice:approve" },
    { workspaceId, roleId: adminRoleId, permissionCode: "payment:post" },
    { workspaceId, roleId: adminRoleId, permissionCode: "ledger:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "fx:write" },
    { workspaceId, roleId: adminRoleId, permissionCode: "budget:manage" },
    {
      workspaceId,
      roleId: adminRoleId,
      permissionCode: "supply_chain:pr_approve",
    },
    { workspaceId, roleId: adminRoleId, permissionCode: "supply_chain:po_create" },
    { workspaceId, roleId: adminRoleId, permissionCode: "governance:write" },
    { workspaceId, roleId: adminRoleId, permissionCode: "exploratory:trigger" },
    { workspaceId, roleId: adminRoleId, permissionCode: "qa_exec:write" },
    { workspaceId, roleId: adminRoleId, permissionCode: "reports:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "qa_lab:configure" },
    { workspaceId, roleId: adminRoleId, permissionCode: "audit:read" },
    { workspaceId, roleId: adminRoleId, permissionCode: "actor:switch" },

    { workspaceId, roleId: auditorRoleId, permissionCode: "workspace:read" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "audit:read" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "ledger:read" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "qa_exec:write" },
    { workspaceId, roleId: auditorRoleId, permissionCode: "reports:read" },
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

  return {
    defaultActorId: defaultActor.id,
    opsDeptId,
    maintDeptId,
  };
}

export async function seedWorkspaceBaseline(
  tx: HesperiaTransaction,
  params: {
    workspaceId: string;
    simulatedNow: Date;
  }
): Promise<SeededWorkspaceSummary> {
  const { workspaceId, simulatedNow } = params;

  const { defaultActorId, opsDeptId, maintDeptId } =
    await ensureOrganizationSeed(tx, workspaceId);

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

  const insertedAssets = await tx
    .insert(assets)
    .values([
      {
        workspaceId,
        facilityId: facility.id,
        code: BASELINE_CODES.ASSET_CODE,
        name: "Main Gas Lift Compressor K-101",
        assetClass: "ROTATING_EQUIPMENT",
        criticality: "CRITICAL",
        operationalStatus: "OPERATIONAL",
        availabilityPct: "100.0000",
      },
      {
        workspaceId,
        facilityId: facility.id,
        code: BASELINE_CODES.POWER_ASSET_CODE,
        name: "Combined-Cycle Gas Turbine GT-01",
        assetClass: "POWER_TURBINE",
        criticality: "HIGH",
        operationalStatus: "OPERATIONAL",
        availabilityPct: "100.0000",
      },
    ])
    .returning();

  const primaryAsset = insertedAssets.find(
    (a) => a.code === BASELINE_CODES.ASSET_CODE
  );
  const powerAsset = insertedAssets.find(
    (a) => a.code === BASELINE_CODES.POWER_ASSET_CODE
  );

  if (!primaryAsset || !powerAsset) {
    throw new Error("Failed to seed baseline assets.");
  }

  const [telemetryPoint] = await tx
    .insert(telemetryPoints)
    .values({
      workspaceId,
      assetId: primaryAsset.id,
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
      primaryAssetId: primaryAsset.id,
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

  const [oilTank] = await tx
    .insert(oilTanks)
    .values({
      workspaceId,
      facilityId: facility.id,
      code: BASELINE_CODES.OIL_TANK_CODE,
      name: "Norte Crude Export Tank T-01",
      referenceTemp: "15C",
      capacityBbl: "100000.0000",
      physicalVolumeBbl: "45000.0000",
      reservedVolumeBbl: "0.0000",
      apiGravity: "33.20",
      densityKgM3: "858.292",
      apiClassification: "LIGHT",
    })
    .returning();

  if (!oilTank) {
    throw new Error("Failed to seed baseline oil tank.");
  }

  const [gasStream] = await tx
    .insert(gasStreams)
    .values({
      workspaceId,
      facilityId: facility.id,
      code: BASELINE_CODES.GAS_STREAM_CODE,
      name: "Norte Dry Sales Gas Stream",
      referenceTempC: "15.00",
      referencePressureKpa: "101.325",
      moistureState: "DRY",
      pcsHhvMjPerSm3: "39.5000",
      compositionJson: {
        CH4: 91.5,
        C2H6: 5.2,
        CO2: 1.8,
        N2: 1.5,
      },
      physicalVolumeSm3: "500000.0000",
      reservedVolumeSm3: "0.0000",
    })
    .returning();

  if (!gasStream) {
    throw new Error("Failed to seed baseline gas stream.");
  }

  const [powerUnit] = await tx
    .insert(powerUnits)
    .values({
      workspaceId,
      facilityId: facility.id,
      primaryAssetId: powerAsset.id,
      code: BASELINE_CODES.POWER_UNIT_CODE,
      name: "Norte Gas Turbine Generator GT-01",
      technologyType: "THERMAL_GAS",
      installedCapacityMw: "120.0000",
      availableCapacityMw: "120.0000",
      currentOutputMw: "85.0000",
    })
    .returning();

  if (!powerUnit) {
    throw new Error("Failed to seed baseline power unit.");
  }

  const dueDate = addUtcDays(simulatedNow, 15);
  const [preventivePlan] = await tx
    .insert(preventivePlans)
    .values({
      workspaceId,
      facilityId: facility.id,
      assetId: primaryAsset.id,
      code: BASELINE_CODES.PREVENTIVE_PLAN_CODE,
      title: "K-101 Compressor 90-Day Bearing & Seal Inspection",
      description:
        "Scheduled preventive inspection and dry-gas seal clearance check.",
      intervalDays: 90,
      nextDueAt: dueDate,
      lastExecutedAt: subtractUtcMonths(simulatedNow, 3),
      defaultPriority: "MEDIUM",
      capacityImpactPct: "20.0000",
      isActive: true,
    })
    .returning();

  if (!preventivePlan) {
    throw new Error("Failed to seed baseline preventive plan.");
  }

  await tx.insert(workspaceTemporalEvents).values({
    workspaceId,
    eventType: "PREVENTIVE_PLAN_DUE",
    entityType: "preventive_plan",
    entityId: preventivePlan.id,
    payload: {
      planCode: preventivePlan.code,
      assetId: primaryAsset.id,
      facilityId: facility.id,
      title: preventivePlan.title,
      priority: preventivePlan.defaultPriority,
      capacityImpactPct: preventivePlan.capacityImpactPct,
    },
    status: "PENDING",
    simulatedAt: dueDate,
  });

  // Slice 3 Trading & Market baseline
  const insertedCounterparties = await tx
    .insert(counterparties)
    .values([
      {
        workspaceId,
        code: "CP-IBERIA-01",
        name: "Iberia Downstream Refining S.A.",
        creditLimitMinor: 50_000_000,
        creditExposureMinor: 0,
      },
      {
        workspaceId,
        code: "CP-NORDIC-01",
        name: "Nordic Grid & Utilities GmbH",
        creditLimitMinor: 25_000_000,
        creditExposureMinor: 0,
      },
    ])
    .returning();

  const cpIberia = insertedCounterparties.find(
    (c) => c.code === "CP-IBERIA-01"
  );
  const cpNordic = insertedCounterparties.find(
    (c) => c.code === "CP-NORDIC-01"
  );
  if (!cpIberia || !cpNordic) {
    throw new Error("Failed to seed baseline counterparties.");
  }

  const insertedIndices = await tx
    .insert(marketIndices)
    .values([
      {
        workspaceId,
        code: "BRENT",
        name: "Simulated Brent Dated Crude",
        commodity: "OIL",
        unit: "bbl",
        currency: "USD",
        latestPriceMinor: 7500,
        quotedAt: simulatedNow,
      },
      {
        workspaceId,
        code: "HENRY_HUB",
        name: "Simulated Henry Hub Natural Gas",
        commodity: "GAS",
        unit: "MMBtu",
        currency: "USD",
        latestPriceMinor: 340,
        quotedAt: simulatedNow,
      },
      {
        workspaceId,
        code: "TTF",
        name: "Simulated Title Transfer Facility Gas",
        commodity: "GAS",
        unit: "MMBtu",
        currency: "USD",
        latestPriceMinor: 1120,
        quotedAt: simulatedNow,
      },
      {
        workspaceId,
        code: "PWR_REGION",
        name: "Simulated Regional Wholesale Power",
        commodity: "POWER",
        unit: "MWh",
        currency: "USD",
        latestPriceMinor: 6500,
        quotedAt: simulatedNow,
      },
    ])
    .returning();

  const idxHenry = insertedIndices.find((i) => i.code === "HENRY_HUB");
  const idxPower = insertedIndices.find((i) => i.code === "PWR_REGION");
  if (!idxHenry || !idxPower) {
    throw new Error("Failed to seed baseline market indices.");
  }

  const validFrom = subtractUtcMonths(simulatedNow, 1);
  const validTo = addUtcDays(simulatedNow, 180);

  await tx.insert(contracts).values([
    {
      workspaceId,
      counterpartyId: cpIberia.id,
      contractNumber: "CTR-OIL-SELL-01",
      commodity: "OIL",
      side: "SELL",
      pricingModel: "FIXED",
      fixedPriceMinor: 7650,
      marketIndexId: null,
      spreadMinor: 0,
      currency: "USD",
      contractedQuantity: "25000.0000",
      quantityUnit: "bbl",
      referenceCondition: "15C",
      status: "ACTIVE",
      validFrom,
      validTo,
    },
    {
      workspaceId,
      counterpartyId: cpNordic.id,
      contractNumber: "CTR-GAS-SELL-01",
      commodity: "GAS",
      side: "SELL",
      pricingModel: "FLOATING",
      fixedPriceMinor: null,
      marketIndexId: idxHenry.id,
      spreadMinor: 50,
      currency: "USD",
      contractedQuantity: "200000.0000",
      quantityUnit: "Sm3",
      referenceCondition: "15C_101.325kPa_DRY",
      status: "ACTIVE",
      validFrom,
      validTo,
    },
    {
      workspaceId,
      counterpartyId: cpNordic.id,
      contractNumber: "CTR-PWR-SELL-01",
      commodity: "POWER",
      side: "SELL",
      pricingModel: "HYBRID",
      fixedPriceMinor: 7000,
      marketIndexId: idxPower.id,
      spreadMinor: 250,
      currency: "USD",
      contractedQuantity: "5000.0000",
      quantityUnit: "MWh",
      referenceCondition: "MWH",
      status: "ACTIVE",
      validFrom,
      validTo,
    },
  ]);

  // Slice 4 Finance baseline: FX, Chart of Accounts, Cost Centers & Budgets
  await tx.insert(fxRates).values([
    {
      workspaceId,
      baseCurrency: "EUR",
      quoteCurrency: "USD",
      rate: "1.08450000",
      effectiveAt: simulatedNow,
      sourceRef: "HESPERIA-FX-BASELINE",
    },
    {
      workspaceId,
      baseCurrency: "GBP",
      quoteCurrency: "USD",
      rate: "1.26500000",
      effectiveAt: simulatedNow,
      sourceRef: "HESPERIA-FX-BASELINE",
    },
    {
      workspaceId,
      baseCurrency: "BRL",
      quoteCurrency: "USD",
      rate: "0.18500000",
      effectiveAt: simulatedNow,
      sourceRef: "HESPERIA-FX-BASELINE",
    },
    {
      workspaceId,
      baseCurrency: "JPY",
      quoteCurrency: "USD",
      rate: "0.00670000",
      effectiveAt: simulatedNow,
      sourceRef: "HESPERIA-FX-BASELINE",
    },
  ]);

  const insertedAccounts = await tx
    .insert(chartOfAccounts)
    .values([
      {
        workspaceId,
        code: "1010",
        name: "Cash & Bank Clearing USD",
        accountType: "ASSET",
        normalBalance: "DEBIT",
      },
      {
        workspaceId,
        code: "1100",
        name: "Accounts Receivable",
        accountType: "ASSET",
        normalBalance: "DEBIT",
      },
      {
        workspaceId,
        code: "2100",
        name: "Accounts Payable",
        accountType: "LIABILITY",
        normalBalance: "CREDIT",
      },
      {
        workspaceId,
        code: "4000",
        name: "Energy Trading Revenue",
        accountType: "REVENUE",
        normalBalance: "CREDIT",
      },
      {
        workspaceId,
        code: "5000",
        name: "Energy Procurement & Ops Expense",
        accountType: "EXPENSE",
        normalBalance: "DEBIT",
      },
    ])
    .returning();

  const expAccount = insertedAccounts.find((a) => a.code === "5000");
  if (!expAccount) {
    throw new Error("Failed to seed baseline expense account.");
  }

  const insertedCostCenters = await tx
    .insert(costCenters)
    .values([
      {
        workspaceId,
        departmentId: opsDeptId,
        code: "CC-OPS-01",
        name: "Norte Offshore Operations",
      },
      {
        workspaceId,
        departmentId: maintDeptId,
        code: "CC-MNT-01",
        name: "Asset Reliability & Turnarounds",
      },
    ])
    .returning();

  const ccOps = insertedCostCenters.find((c) => c.code === "CC-OPS-01");
  const ccMaint = insertedCostCenters.find((c) => c.code === "CC-MNT-01");
  if (!ccOps || !ccMaint) {
    throw new Error("Failed to seed baseline cost centers.");
  }

  await tx.insert(budgets).values([
    {
      workspaceId,
      costCenterId: ccOps.id,
      accountId: expAccount.id,
      fiscalYear: simulatedNow.getUTCFullYear(),
      currency: "USD",
      allocatedMinor: 25_000_000,
      committedMinor: 0,
      actualMinor: 0,
    },
    {
      workspaceId,
      costCenterId: ccMaint.id,
      accountId: expAccount.id,
      fiscalYear: simulatedNow.getUTCFullYear(),
      currency: "USD",
      allocatedMinor: 15_000_000,
      committedMinor: 0,
      actualMinor: 0,
    },
  ]);

  // Slice 5 Supply Chain & Governance baseline
  await tx.insert(suppliers).values([
    {
      workspaceId,
      code: "SUP-ROTATING-01",
      name: "Atlas Turbomachinery & Bearings Ltd.",
      category: "CRITICAL_ROTATING_SPARES",
    },
    {
      workspaceId,
      code: "SUP-VALVES-01",
      name: "Meridian Process Seals & Instrumentation",
      category: "PROCESS_SEALS_AND_VALVES",
    },
  ]);

  await tx.insert(spareParts).values([
    {
      workspaceId,
      code: "PART-BRG-K101",
      name: "K-101 Outboard Thrust Bearing Assembly",
      unit: "EA",
      stockQuantity: "4.0000",
      minStockQuantity: "2.0000",
      unitCostMinor: 450_000,
      currency: "USD",
    },
    {
      workspaceId,
      code: "PART-SEAL-GT01",
      name: "GT-01 Dry-Gas Cartridge Seal Kit",
      unit: "EA",
      stockQuantity: "1.0000",
      minStockQuantity: "2.0000",
      unitCostMinor: 820_000,
      currency: "USD",
    },
  ]);

  await tx.insert(riskAssessments).values({
    workspaceId,
    facilityId: facility.id,
    code: "RSK-NORTE-01",
    title: "K-101 Compressor Bearing Fatigue Exposure",
    category: "OPERATIONAL_RELIABILITY",
    likelihoodScore: 4,
    impactScore: 4,
    riskScore: 16,
    mitigationPlan:
      "Maintain continuous vibration monitoring and keep 2+ spare bearings in stock.",
    status: "OPEN",
    ownerActorId: defaultActorId,
    simulatedAt: simulatedNow,
  });

  await tx.insert(complianceObligations).values({
    workspaceId,
    code: "CMP-ENV-2026",
    authority: "Offshore Energy & Environmental Regulator",
    title: "Annual Flare & Compressor Seal Integrity Filing",
    dueAt: addUtcDays(simulatedNow, 45),
    status: "COMPLIANT",
    ownerActorId: defaultActorId,
  });

  const initialSopSummary =
    "Baseline Operating Procedure SOP-K101: Maintain bearing vibration <= 4.50 mm/s and verify dry-gas seal delta-P before restart.";
  const [sopDoc] = await tx
    .insert(documents)
    .values({
      workspaceId,
      docCode: "DOC-SOP-K101",
      title: "Compressor K-101 Standard Operating & Integrity Procedure",
      domain: "ASSET_MANAGEMENT",
      currentVersion: 1,
      status: "ACTIVE",
      createdByActorId: defaultActorId,
    })
    .returning();

  if (!sopDoc) {
    throw new Error("Failed to seed baseline governance document.");
  }

  await tx.insert(documentVersions).values({
    workspaceId,
    documentId: sopDoc.id,
    versionNumber: 1,
    contentSummary: initialSopSummary,
    checksumSha256: computeDocumentChecksumSha256(initialSopSummary),
    authorActorId: defaultActorId,
    simulatedAt: simulatedNow,
  });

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
    primaryAssetId: primaryAsset.id,
    powerAssetId: powerAsset.id,
    telemetryPointId: telemetryPoint.id,
    oilProductionUnitId: oilUnit.id,
    oilTankId: oilTank.id,
    gasStreamId: gasStream.id,
    powerUnitId: powerUnit.id,
    preventivePlanId: preventivePlan.id,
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
    .delete(qaExecutions)
    .where(eq(qaExecutions.workspaceId, workspaceId));

  await tx
    .delete(goodsReceipts)
    .where(eq(goodsReceipts.workspaceId, workspaceId));
  await tx
    .delete(purchaseOrders)
    .where(eq(purchaseOrders.workspaceId, workspaceId));
  await tx
    .delete(purchaseRequisitions)
    .where(eq(purchaseRequisitions.workspaceId, workspaceId));
  await tx.delete(spareParts).where(eq(spareParts.workspaceId, workspaceId));
  await tx.delete(suppliers).where(eq(suppliers.workspaceId, workspaceId));

  await tx
    .delete(documentVersions)
    .where(eq(documentVersions.workspaceId, workspaceId));
  await tx.delete(documents).where(eq(documents.workspaceId, workspaceId));
  await tx
    .delete(complianceObligations)
    .where(eq(complianceObligations.workspaceId, workspaceId));
  await tx
    .delete(hseIncidents)
    .where(eq(hseIncidents.workspaceId, workspaceId));
  await tx
    .delete(riskAssessments)
    .where(eq(riskAssessments.workspaceId, workspaceId));

  await tx
    .delete(journalLines)
    .where(eq(journalLines.workspaceId, workspaceId));
  await tx
    .delete(journalEntries)
    .where(eq(journalEntries.workspaceId, workspaceId));
  await tx.delete(payments).where(eq(payments.workspaceId, workspaceId));
  await tx.delete(invoices).where(eq(invoices.workspaceId, workspaceId));
  await tx.delete(settlements).where(eq(settlements.workspaceId, workspaceId));
  await tx.delete(budgets).where(eq(budgets.workspaceId, workspaceId));
  await tx.delete(costCenters).where(eq(costCenters.workspaceId, workspaceId));
  await tx
    .delete(chartOfAccounts)
    .where(eq(chartOfAccounts.workspaceId, workspaceId));
  await tx.delete(fxRates).where(eq(fxRates.workspaceId, workspaceId));

  await tx.delete(schedules).where(eq(schedules.workspaceId, workspaceId));
  await tx.delete(trades).where(eq(trades.workspaceId, workspaceId));
  await tx.delete(contracts).where(eq(contracts.workspaceId, workspaceId));
  await tx
    .delete(marketIndices)
    .where(eq(marketIndices.workspaceId, workspaceId));
  await tx
    .delete(counterparties)
    .where(eq(counterparties.workspaceId, workspaceId));

  await tx
    .delete(oilMovements)
    .where(eq(oilMovements.workspaceId, workspaceId));
  await tx.delete(oilTanks).where(eq(oilTanks.workspaceId, workspaceId));
  await tx
    .delete(oilProductionUnits)
    .where(eq(oilProductionUnits.workspaceId, workspaceId));

  await tx
    .delete(gasMovements)
    .where(eq(gasMovements.workspaceId, workspaceId));
  await tx.delete(gasStreams).where(eq(gasStreams.workspaceId, workspaceId));

  await tx
    .delete(powerCapacityReservations)
    .where(eq(powerCapacityReservations.workspaceId, workspaceId));
  await tx
    .delete(powerGenerationRecords)
    .where(eq(powerGenerationRecords.workspaceId, workspaceId));
  await tx.delete(powerUnits).where(eq(powerUnits.workspaceId, workspaceId));

  await tx
    .delete(inspections)
    .where(eq(inspections.workspaceId, workspaceId));
  await tx
    .delete(preventivePlans)
    .where(eq(preventivePlans.workspaceId, workspaceId));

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