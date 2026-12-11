import {
  computeDeterministicStaleBpd,
  computeDeterministicStaleExposureMinor,
} from "@/platform/qa-lab/fault-injection";
import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { HesperiaDb, HesperiaTransaction } from "@/db";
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
  workspaceTemporalEvents,
} from "@/db/schema";
import type { AuthenticatedContext } from "@/platform/auth/session";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  calculateAvailableCapacityBpd,
  formatScaledDecimal,
  parseScaledDecimal,
  resolveEffectiveReductionPct,
} from "@/platform/precision-kernel";

const HUNDRED_PCT_SCALED = 1_000_000n;

function criticalityToLevel(
  criticality: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL"
): number {
  switch (criticality) {
    case "LOW":
      return 1;
    case "MEDIUM":
      return 2;
    case "HIGH":
      return 3;
    case "CRITICAL":
      return 4;
  }
}

export async function readWorkspaceSnapshot(
  db: HesperiaDb,
  ctx: AuthenticatedContext,
  options?: { simulateStaleBalance?: boolean }
) {
  const wsId = ctx.workspace.id;

  const [
    deptRows,
    roleRows,
    permRows,
    actorRows,
    facilityRows,
    assetRows,
    pointRows,
    readingRows,
    alarmRows,
    alarmEventRows,
    workOrderRows,
    availabilityRows,
    oilUnitRows,
    oilTankRows,
    oilMovementRows,
    gasStreamRows,
    gasMovementRows,
    powerUnitRows,
    powerGenerationRows,
    powerReservationRows,
    inspectionRows,
    preventivePlanRows,
    temporalEventRows,
    counterpartyRows,
    marketIndexRows,
    contractRows,
    tradeRows,
    scheduleRows,
    fxRateRows,
    accountRows,
    costCenterRows,
    budgetRows,
    settlementRows,
    invoiceRows,
    paymentRows,
    journalEntryRows,
    journalLineRows,
    supplierRows,
    sparePartRows,
    prRows,
    poRows,
    goodsReceiptRows,
    riskRows,
    hseRows,
    complianceRows,
    documentRows,
    documentVersionRows,
    qaExecutionRows,
    qaFaultRows,
  ] = await Promise.all([
    db.select().from(departments).where(eq(departments.workspaceId, wsId)),
    db.select().from(roles).where(eq(roles.workspaceId, wsId)),
    db
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.workspaceId, wsId)),
    db.select().from(actors).where(eq(actors.workspaceId, wsId)),
    db.select().from(facilities).where(eq(facilities.workspaceId, wsId)),
    db
      .select()
      .from(assets)
      .where(eq(assets.workspaceId, wsId))
      .orderBy(asc(assets.code)),
    db
      .select()
      .from(telemetryPoints)
      .where(eq(telemetryPoints.workspaceId, wsId)),
    db
      .select()
      .from(telemetryReadings)
      .where(eq(telemetryReadings.workspaceId, wsId))
      .orderBy(
        desc(telemetryReadings.simulatedAt),
        desc(telemetryReadings.recordedAt)
      )
      .limit(25),
    db
      .select()
      .from(alarms)
      .where(eq(alarms.workspaceId, wsId))
      .orderBy(desc(alarms.updatedAt)),
    db
      .select()
      .from(alarmEvents)
      .where(eq(alarmEvents.workspaceId, wsId))
      .orderBy(desc(alarmEvents.recordedAt))
      .limit(30),
    db
      .select()
      .from(workOrders)
      .where(eq(workOrders.workspaceId, wsId))
      .orderBy(desc(workOrders.createdAt)),
    db
      .select()
      .from(assetAvailabilityEvents)
      .where(eq(assetAvailabilityEvents.workspaceId, wsId))
      .orderBy(desc(assetAvailabilityEvents.startsAt)),
    db
      .select()
      .from(oilProductionUnits)
      .where(eq(oilProductionUnits.workspaceId, wsId)),
    db
      .select()
      .from(oilTanks)
      .where(eq(oilTanks.workspaceId, wsId))
      .orderBy(asc(oilTanks.code)),
    db
      .select()
      .from(oilMovements)
      .where(eq(oilMovements.workspaceId, wsId))
      .orderBy(desc(oilMovements.simulatedAt), desc(oilMovements.recordedAt))
      .limit(25),
    db
      .select()
      .from(gasStreams)
      .where(eq(gasStreams.workspaceId, wsId))
      .orderBy(asc(gasStreams.code)),
    db
      .select()
      .from(gasMovements)
      .where(eq(gasMovements.workspaceId, wsId))
      .orderBy(desc(gasMovements.simulatedAt), desc(gasMovements.recordedAt))
      .limit(25),
    db
      .select()
      .from(powerUnits)
      .where(eq(powerUnits.workspaceId, wsId))
      .orderBy(asc(powerUnits.code)),
    db
      .select()
      .from(powerGenerationRecords)
      .where(eq(powerGenerationRecords.workspaceId, wsId))
      .orderBy(
        desc(powerGenerationRecords.simulatedAt),
        desc(powerGenerationRecords.recordedAt)
      )
      .limit(25),
    db
      .select()
      .from(powerCapacityReservations)
      .where(eq(powerCapacityReservations.workspaceId, wsId))
      .orderBy(desc(powerCapacityReservations.windowStart))
      .limit(25),
    db
      .select()
      .from(inspections)
      .where(eq(inspections.workspaceId, wsId))
      .orderBy(desc(inspections.simulatedAt), desc(inspections.recordedAt))
      .limit(25),
    db
      .select()
      .from(preventivePlans)
      .where(eq(preventivePlans.workspaceId, wsId))
      .orderBy(asc(preventivePlans.code)),
    db
      .select()
      .from(workspaceTemporalEvents)
      .where(eq(workspaceTemporalEvents.workspaceId, wsId))
      .orderBy(asc(workspaceTemporalEvents.simulatedAt))
      .limit(25),
    db
      .select()
      .from(counterparties)
      .where(eq(counterparties.workspaceId, wsId))
      .orderBy(asc(counterparties.code)),
    db
      .select()
      .from(marketIndices)
      .where(eq(marketIndices.workspaceId, wsId))
      .orderBy(asc(marketIndices.code)),
    db
      .select()
      .from(contracts)
      .where(eq(contracts.workspaceId, wsId))
      .orderBy(asc(contracts.contractNumber)),
    db
      .select()
      .from(trades)
      .where(eq(trades.workspaceId, wsId))
      .orderBy(desc(trades.createdAt))
      .limit(30),
    db
      .select()
      .from(schedules)
      .where(eq(schedules.workspaceId, wsId))
      .orderBy(desc(schedules.createdAt))
      .limit(30),
    db
      .select()
      .from(fxRates)
      .where(eq(fxRates.workspaceId, wsId))
      .orderBy(asc(fxRates.baseCurrency)),
    db
      .select()
      .from(chartOfAccounts)
      .where(eq(chartOfAccounts.workspaceId, wsId))
      .orderBy(asc(chartOfAccounts.code)),
    db
      .select()
      .from(costCenters)
      .where(eq(costCenters.workspaceId, wsId))
      .orderBy(asc(costCenters.code)),
    db.select().from(budgets).where(eq(budgets.workspaceId, wsId)),
    db
      .select()
      .from(settlements)
      .where(eq(settlements.workspaceId, wsId))
      .orderBy(desc(settlements.createdAt))
      .limit(30),
    db
      .select()
      .from(invoices)
      .where(eq(invoices.workspaceId, wsId))
      .orderBy(desc(invoices.createdAt))
      .limit(30),
    db
      .select()
      .from(payments)
      .where(eq(payments.workspaceId, wsId))
      .orderBy(desc(payments.recordedAt))
      .limit(30),
    db
      .select()
      .from(journalEntries)
      .where(eq(journalEntries.workspaceId, wsId))
      .orderBy(desc(journalEntries.recordedAt))
      .limit(30),
    db.select().from(journalLines).where(eq(journalLines.workspaceId, wsId)),
    db
      .select()
      .from(suppliers)
      .where(eq(suppliers.workspaceId, wsId))
      .orderBy(asc(suppliers.code)),
    db
      .select()
      .from(spareParts)
      .where(eq(spareParts.workspaceId, wsId))
      .orderBy(asc(spareParts.code)),
    db
      .select()
      .from(purchaseRequisitions)
      .where(eq(purchaseRequisitions.workspaceId, wsId))
      .orderBy(desc(purchaseRequisitions.createdAt))
      .limit(30),
    db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.workspaceId, wsId))
      .orderBy(desc(purchaseOrders.createdAt))
      .limit(30),
    db
      .select()
      .from(goodsReceipts)
      .where(eq(goodsReceipts.workspaceId, wsId))
      .orderBy(desc(goodsReceipts.recordedAt))
      .limit(30),
    db
      .select()
      .from(riskAssessments)
      .where(eq(riskAssessments.workspaceId, wsId))
      .orderBy(desc(riskAssessments.createdAt))
      .limit(30),
    db
      .select()
      .from(hseIncidents)
      .where(eq(hseIncidents.workspaceId, wsId))
      .orderBy(desc(hseIncidents.recordedAt))
      .limit(30),
    db
      .select()
      .from(complianceObligations)
      .where(eq(complianceObligations.workspaceId, wsId))
      .orderBy(asc(complianceObligations.code)),
    db
      .select()
      .from(documents)
      .where(eq(documents.workspaceId, wsId))
      .orderBy(asc(documents.docCode)),
    db
      .select()
      .from(documentVersions)
      .where(eq(documentVersions.workspaceId, wsId))
      .orderBy(desc(documentVersions.versionNumber))
      .limit(30),
    db
      .select()
      .from(qaExecutions)
      .where(eq(qaExecutions.workspaceId, wsId))
      .orderBy(desc(qaExecutions.recordedAt))
      .limit(30),
    db
      .select()
      .from(qaFaultConfigs)
      .where(eq(qaFaultConfigs.workspaceId, wsId))
      .limit(1),
  ]);

  const deptMap = new Map(deptRows.map((d) => [d.id, d]));
  const roleMap = new Map(roleRows.map((r) => [r.id, r]));
  const permsByRole = new Map<string, string[]>();

  for (const p of permRows) {
    const list = permsByRole.get(p.roleId) ?? [];
    list.push(p.permissionCode);
    permsByRole.set(p.roleId, list);
  }

  const enrichedActors = actorRows.map((actor) => {
    const role = roleMap.get(actor.roleId);
    const dept = deptMap.get(actor.departmentId);
    return {
      id: actor.id,
      employeeCode: actor.employeeCode,
      displayName: actor.displayName,
      jobTitle: actor.jobTitle,
      isActive: actor.isActive,
      department: dept ? { id: dept.id, code: dept.code, name: dept.name } : null,
      role: role
        ? {
            id: role.id,
            code: role.code,
            name: role.name,
            approvalLimitMinor: role.approvalLimitMinor,
            maxCriticalityLevel: role.maxCriticalityLevel,
            permissions: permsByRole.get(role.id) ?? [],
          }
        : null,
    };
  });

  const effectiveOilUnits = options?.simulateStaleBalance
    ? oilUnitRows.map((u) => ({
        ...u,
        availableCapacityBpd: computeDeterministicStaleBpd(
          u.availableCapacityBpd
        ),
      }))
    : oilUnitRows;

  const effectiveCounterparties = options?.simulateStaleBalance
    ? counterpartyRows.map((c) => ({
        ...c,
        creditExposureMinor: computeDeterministicStaleExposureMinor(
          c.creditExposureMinor
        ),
      }))
    : counterpartyRows;

  const effectiveBudgets = options?.simulateStaleBalance
    ? budgetRows.map((b) => ({
        ...b,
        committedMinor: 0,
        actualMinor: 0,
      }))
    : budgetRows;

  return {
    workspace: ctx.workspace,
    activeSession: {
      id: ctx.session.id,
      isQaAutomation: ctx.session.isQaAutomation,
      activeActorId: ctx.actor.id,
      activeActorCode: ctx.actor.employeeCode,
      activeRoleCode: ctx.role.code,
      permissions: Array.from(ctx.permissions).sort(),
    },
    actors: enrichedActors,
    facilities: facilityRows,
    assets: assetRows,
    telemetryPoints: pointRows,
    telemetryReadings: readingRows,
    alarms: alarmRows,
    alarmEvents: alarmEventRows,
    workOrders: workOrderRows,
    availabilityEvents: availabilityRows,
    oilUnits: effectiveOilUnits,
    oilTanks: oilTankRows,
    oilMovements: oilMovementRows,
    gasStreams: gasStreamRows,
    gasMovements: gasMovementRows,
    powerUnits: powerUnitRows,
    powerGenerationRecords: powerGenerationRows,
    powerReservations: powerReservationRows,
    inspections: inspectionRows,
    preventivePlans: preventivePlanRows,
    temporalEvents: temporalEventRows,
    counterparties: effectiveCounterparties,
    marketIndices: marketIndexRows,
    contracts: contractRows,
    trades: tradeRows,
    schedules: scheduleRows,
    fxRates: fxRateRows,
    chartOfAccounts: accountRows,
    costCenters: costCenterRows,
    budgets: effectiveBudgets,
    settlements: settlementRows,
    invoices: invoiceRows,
    payments: paymentRows,
    journalEntries: journalEntryRows,
    journalLines: journalLineRows,
    suppliers: supplierRows,
    spareParts: sparePartRows,
    purchaseRequisitions: prRows,
    purchaseOrders: poRows,
    goodsReceipts: goodsReceiptRows,
    riskAssessments: riskRows,
    hseIncidents: hseRows,
    complianceObligations: complianceRows,
    documents: documentRows,
    documentVersions: documentVersionRows,
    qaExecutions: qaExecutionRows,
    qaFaultConfig: qaFaultRows[0] ?? null,
  };
}

export async function recordTelemetryAndEvaluateAlarm(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    telemetryPointId: string;
    value: string | null;
    unit: string;
    quality: "NORMAL" | "ABNORMAL" | "ABSENT" | "DEGRADED" | "INVALID";
    sourceRef: string;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [point] = await tx
    .select()
    .from(telemetryPoints)
    .where(
      and(
        eq(telemetryPoints.workspaceId, wsId),
        eq(telemetryPoints.id, input.telemetryPointId)
      )
    )
    .limit(1);

  if (!point) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Telemetry point was not found in the active workspace.",
    });
  }

  if (input.unit !== point.unit) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Telemetry unit mismatch. Expected "${point.unit}", received "${input.unit}".`,
    });
  }

  const isUnavailableReading =
    input.quality === "ABSENT" || input.quality === "INVALID";
  if (isUnavailableReading && input.value !== null) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Readings with quality "${input.quality}" must carry a null value.`,
    });
  }
  if (!isUnavailableReading && input.value === null) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Readings with quality "${input.quality}" require a numeric string value.`,
    });
  }

  if (input.value !== null) {
    try {
      parseScaledDecimal(input.value, 6, "Telemetry reading value");
    } catch (err) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message:
          err instanceof Error ? err.message : "Invalid telemetry numeric value.",
      });
    }
  }

  const [reading] = await tx
    .insert(telemetryReadings)
    .values({
      workspaceId: wsId,
      telemetryPointId: point.id,
      value: input.value,
      unit: input.unit,
      quality: input.quality,
      sourceRef: input.sourceRef,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!reading) {
    throw new Error("Failed to insert telemetry reading.");
  }

  if (input.quality !== "NORMAL" && input.quality !== "ABNORMAL") {
    return {
      reading,
      alarm: null,
      alarmTransitioned: false,
      note: `Reading recorded with quality "${input.quality}"; automatic limit evaluation skipped per Spec 06.`,
    };
  }

  const valScaled = parseScaledDecimal(input.value as string, 6, "Value");
  const minScaled = parseScaledDecimal(point.minNormal, 6, "Min normal");
  const maxScaled = parseScaledDecimal(point.maxNormal, 6, "Max normal");
  const critScaled = parseScaledDecimal(
    point.criticalThreshold,
    6,
    "Critical threshold"
  );

  const isOutOfRange = valScaled < minScaled || valScaled > maxScaled;
  const severity = valScaled >= critScaled ? "CRITICAL" : "HIGH";

  const [openAlarm] = await tx
    .select()
    .from(alarms)
    .where(
      and(
        eq(alarms.workspaceId, wsId),
        eq(alarms.telemetryPointId, point.id),
        ne(alarms.state, "NORMAL")
      )
    )
    .for("update")
    .limit(1);

  if (isOutOfRange) {
    const alarmMessage = `${point.variableName} (${point.tag}) out of normal range: ${input.value} ${point.unit}`;

    if (!openAlarm) {
      const [createdAlarm] = await tx
        .insert(alarms)
        .values({
          workspaceId: wsId,
          assetId: point.assetId,
          telemetryPointId: point.id,
          state: "ACTIVE_UNACK",
          severity,
          message: alarmMessage,
          reactivationCount: 0,
          activatedAt: ctx.workspace.simulatedNow,
        })
        .returning();

      if (!createdAlarm) {
        throw new Error("Failed to create SCADA alarm.");
      }

      await tx.insert(alarmEvents).values({
        workspaceId: wsId,
        alarmId: createdAlarm.id,
        fromState: null,
        toState: "ACTIVE_UNACK",
        actorId: ctx.actor.id,
        note: alarmMessage,
        simulatedAt: ctx.workspace.simulatedNow,
      });

      return {
        reading,
        alarm: createdAlarm,
        alarmTransitioned: true,
        note: "New SCADA alarm activated (ACTIVE_UNACK).",
      };
    }

    if (openAlarm.state === "RTN_UNACK") {
      const [reactivated] = await tx
        .update(alarms)
        .set({
          state: "ACTIVE_UNACK",
          severity,
          message: alarmMessage,
          reactivationCount: openAlarm.reactivationCount + 1,
          activatedAt: ctx.workspace.simulatedNow,
          returnedToNormalAt: null,
          version: openAlarm.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, openAlarm.id)))
        .returning();

      await tx.insert(alarmEvents).values({
        workspaceId: wsId,
        alarmId: openAlarm.id,
        fromState: "RTN_UNACK",
        toState: "ACTIVE_UNACK",
        actorId: ctx.actor.id,
        note: `Alarm reactivated before clear: ${alarmMessage}`,
        simulatedAt: ctx.workspace.simulatedNow,
      });

      return {
        reading,
        alarm: reactivated ?? openAlarm,
        alarmTransitioned: true,
        note: "Alarm reactivated from RTN_UNACK to ACTIVE_UNACK.",
      };
    }

    const nextSeverity =
      openAlarm.severity === "CRITICAL" || severity === "CRITICAL"
        ? "CRITICAL"
        : openAlarm.severity;

    const [keptOpen] = await tx
      .update(alarms)
      .set({
        severity: nextSeverity,
        message: alarmMessage,
        version: openAlarm.version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, openAlarm.id)))
      .returning();

    await tx.insert(alarmEvents).values({
      workspaceId: wsId,
      alarmId: openAlarm.id,
      fromState: openAlarm.state,
      toState: openAlarm.state,
      actorId: ctx.actor.id,
      note: `Continued out-of-range telemetry (${input.value} ${point.unit}).`,
      simulatedAt: ctx.workspace.simulatedNow,
    });

    return {
      reading,
      alarm: keptOpen ?? openAlarm,
      alarmTransitioned: false,
      note: `Existing alarm remained in ${openAlarm.state}.`,
    };
  }

  if (
    openAlarm &&
    (openAlarm.state === "ACTIVE_UNACK" || openAlarm.state === "ACTIVE_ACK")
  ) {
    const [returned] = await tx
      .update(alarms)
      .set({
        state: "RTN_UNACK",
        returnedToNormalAt: ctx.workspace.simulatedNow,
        version: openAlarm.version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, openAlarm.id)))
      .returning();

    await tx.insert(alarmEvents).values({
      workspaceId: wsId,
      alarmId: openAlarm.id,
      fromState: openAlarm.state,
      toState: "RTN_UNACK",
      actorId: ctx.actor.id,
      note: `Process variable returned to normal range (${input.value} ${point.unit}).`,
      simulatedAt: ctx.workspace.simulatedNow,
    });

    return {
      reading,
      alarm: returned ?? openAlarm,
      alarmTransitioned: true,
      note: "Alarm transitioned to RTN_UNACK awaiting operator acknowledgment/clear.",
    };
  }

  return {
    reading,
    alarm: openAlarm ?? null,
    alarmTransitioned: false,
    note: "Telemetry recorded within normal operating limits.",
  };
}

export async function transitionScadaAlarm(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  alarmId: string;
  input: {
    action: "ACKNOWLEDGE" | "CLEAR";
    expectedVersion: number;
    note?: string;
  };
}) {
  const { tx, ctx, alarmId, input } = params;
  const wsId = ctx.workspace.id;

  const [alarm] = await tx
    .select()
    .from(alarms)
    .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, alarmId)))
    .for("update")
    .limit(1);

  if (!alarm) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "SCADA alarm was not found in the active workspace.",
    });
  }

  if (alarm.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Alarm version conflict. Expected ${input.expectedVersion}, actual ${alarm.version}.`,
    });
  }

  const requiredPerm =
    input.action === "ACKNOWLEDGE" ? "alarm:acknowledge" : "alarm:clear";

  if (!ctx.permissions.has(requiredPerm)) {
    throw new HesperiaAppError({
      status: 403,
      code: "FORBIDDEN_RBAC",
      message: `Actor ${ctx.actor.employeeCode} (${ctx.role.code}) lacks permission: ${requiredPerm}.`,
    });
  }

  let nextState: "ACTIVE_ACK" | "NORMAL";
  let acknowledgedAt = alarm.acknowledgedAt;
  let acknowledgedByActorId = alarm.acknowledgedByActorId;
  let clearedAt = alarm.clearedAt;

  if (input.action === "ACKNOWLEDGE") {
    if (alarm.state === "ACTIVE_UNACK") {
      nextState = "ACTIVE_ACK";
      acknowledgedAt = ctx.workspace.simulatedNow;
      acknowledgedByActorId = ctx.actor.id;
    } else if (alarm.state === "RTN_UNACK") {
      nextState = "NORMAL";
      acknowledgedAt = acknowledgedAt ?? ctx.workspace.simulatedNow;
      acknowledgedByActorId = acknowledgedByActorId ?? ctx.actor.id;
      clearedAt = ctx.workspace.simulatedNow;
    } else {
      throw new HesperiaAppError({
        status: 409,
        code: "STATE_CONFLICT",
        message: `Cannot ACKNOWLEDGE alarm in state "${alarm.state}".`,
      });
    }
  } else {
    if (alarm.state !== "RTN_UNACK") {
      throw new HesperiaAppError({
        status: 409,
        code: "STATE_CONFLICT",
        message: `Cannot CLEAR alarm in state "${alarm.state}". Alarm condition must return to normal (RTN_UNACK) first.`,
      });
    }
    nextState = "NORMAL";
    clearedAt = ctx.workspace.simulatedNow;
  }

  const [updated] = await tx
    .update(alarms)
    .set({
      state: nextState,
      acknowledgedAt,
      acknowledgedByActorId,
      clearedAt,
      version: alarm.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, alarm.id)))
    .returning();

  if (!updated) {
    throw new Error("Failed to update SCADA alarm state.");
  }

  await tx.insert(alarmEvents).values({
    workspaceId: wsId,
    alarmId: alarm.id,
    fromState: alarm.state,
    toState: nextState,
    actorId: ctx.actor.id,
    note:
      input.note?.trim() ||
      `Operator ${ctx.actor.employeeCode} executed ${input.action}.`,
    simulatedAt: ctx.workspace.simulatedNow,
  });

  return { before: alarm, after: updated };
}

export async function createCorrectiveWorkOrder(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    facilityId: string;
    assetId: string;
    alarmId?: string | null;
    priority: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    title: string;
    description: string;
    capacityImpactPct: string;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [facility] = await tx
    .select()
    .from(facilities)
    .where(
      and(eq(facilities.workspaceId, wsId), eq(facilities.id, input.facilityId))
    )
    .limit(1);

  if (!facility) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Facility was not found in the active workspace.",
    });
  }

  const [asset] = await tx
    .select()
    .from(assets)
    .where(and(eq(assets.workspaceId, wsId), eq(assets.id, input.assetId)))
    .limit(1);

  if (!asset) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Asset was not found in the active workspace.",
    });
  }

  if (asset.facilityId !== facility.id) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Selected asset does not belong to the specified facility.",
    });
  }

  if (input.alarmId) {
    const [alarm] = await tx
      .select()
      .from(alarms)
      .where(and(eq(alarms.workspaceId, wsId), eq(alarms.id, input.alarmId)))
      .limit(1);

    if (!alarm) {
      throw new HesperiaAppError({
        status: 404,
        code: "NOT_FOUND",
        message: "Linked alarm was not found in the active workspace.",
      });
    }

    if (alarm.assetId !== asset.id) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: "Linked alarm does not belong to the specified asset.",
      });
    }
  }

  let scaledImpact: bigint;
  try {
    scaledImpact = parseScaledDecimal(
      input.capacityImpactPct,
      4,
      "Capacity impact (%)"
    );
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid capacity impact percentage.",
    });
  }

  if (scaledImpact < 0n || scaledImpact > HUNDRED_PCT_SCALED) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Capacity impact percentage must be between 0 and 100.",
    });
  }

  const normalizedImpact = formatScaledDecimal(scaledImpact, 4);
  const orderNumber = `WO-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(workOrders)
    .values({
      workspaceId: wsId,
      facilityId: facility.id,
      assetId: asset.id,
      alarmId: input.alarmId ?? null,
      orderNumber,
      orderType: "CORRECTIVE",
      priority: input.priority,
      status: "PENDING_APPROVAL",
      title: input.title.trim(),
      description: input.description.trim(),
      capacityImpactPct: normalizedImpact,
      requesterActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create corrective work order.");
  }

  return created;
}

export async function reviewCorrectiveWorkOrder(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  workOrderId: string;
  input: {
    decision: "APPROVE" | "REJECT";
    expectedVersion: number;
    rejectionReason?: string;
  };
}) {
  const { tx, ctx, workOrderId, input } = params;
  const wsId = ctx.workspace.id;

  const requiredPerm =
    input.decision === "APPROVE" ? "work_order:approve" : "work_order:reject";

  if (!ctx.permissions.has(requiredPerm)) {
    throw new HesperiaAppError({
      status: 403,
      code: "FORBIDDEN_RBAC",
      message: `Actor ${ctx.actor.employeeCode} (${ctx.role.code}) lacks permission: ${requiredPerm}.`,
    });
  }

  const [wo] = await tx
    .select()
    .from(workOrders)
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, workOrderId)))
    .for("update")
    .limit(1);

  if (!wo) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Work order was not found in the active workspace.",
    });
  }

  if (wo.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Work order version conflict. Expected ${input.expectedVersion}, actual ${wo.version}.`,
    });
  }

  if (wo.status !== "PENDING_APPROVAL") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Work order in status "${wo.status}" cannot be reviewed.`,
    });
  }

  if (wo.requesterActorId === ctx.actor.id) {
    throw new HesperiaAppError({
      status: 403,
      code: "SOD_VIOLATION",
      message:
        "Separation of Duties violation: the requester cannot approve or reject their own work order.",
    });
  }

  const requiredCriticality = criticalityToLevel(wo.priority);
  if (ctx.role.maxCriticalityLevel < requiredCriticality) {
    throw new HesperiaAppError({
      status: 403,
      code: "APPROVAL_LIMIT_EXCEEDED",
      message: `Role ${ctx.role.code} lacks criticality authority for ${wo.priority} work orders.`,
    });
  }

  if (
    input.decision === "REJECT" &&
    (!input.rejectionReason || input.rejectionReason.trim().length < 3)
  ) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        "A rejection reason (minimum 3 characters) is required when rejecting a work order.",
    });
  }

  const nextStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";

  const [updated] = await tx
    .update(workOrders)
    .set({
      status: nextStatus,
      approverActorId: ctx.actor.id,
      rejectionReason:
        input.decision === "REJECT"
          ? (input.rejectionReason?.trim() ?? null)
          : null,
      version: wo.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, wo.id)))
    .returning();

  if (!updated) {
    throw new Error("Failed to update work order review status.");
  }

  return { before: wo, after: updated };
}

async function recalculateAssetAndOilUnitCapacity(
  tx: HesperiaTransaction,
  workspaceId: string,
  assetId: string
) {
  const [asset] = await tx
    .select()
    .from(assets)
    .where(and(eq(assets.workspaceId, workspaceId), eq(assets.id, assetId)))
    .for("update")
    .limit(1);

  if (!asset) {
    throw new Error("Referenced asset missing during capacity recalculation.");
  }

  const activeEvents = await tx
    .select()
    .from(assetAvailabilityEvents)
    .where(
      and(
        eq(assetAvailabilityEvents.workspaceId, workspaceId),
        eq(assetAvailabilityEvents.assetId, assetId),
        eq(assetAvailabilityEvents.isActive, true)
      )
    );

  const effectiveReductionPct = resolveEffectiveReductionPct(activeEvents);
  const reductionScaled = parseScaledDecimal(effectiveReductionPct, 4);
  const availabilityPct = formatScaledDecimal(
    HUNDRED_PCT_SCALED - reductionScaled,
    4
  );

  const operationalStatus =
    reductionScaled >= HUNDRED_PCT_SCALED
      ? ("OUT_OF_SERVICE" as const)
      : reductionScaled > 0n
        ? ("DEGRADED" as const)
        : ("OPERATIONAL" as const);

  const [updatedAsset] = await tx
    .update(assets)
    .set({
      operationalStatus,
      availabilityPct,
      version: asset.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(assets.workspaceId, workspaceId), eq(assets.id, asset.id)))
    .returning();

  const linkedOilUnits = await tx
    .select()
    .from(oilProductionUnits)
    .where(
      and(
        eq(oilProductionUnits.workspaceId, workspaceId),
        eq(oilProductionUnits.primaryAssetId, asset.id)
      )
    )
    .for("update");

  const updatedOilUnits = [];
  for (const unit of linkedOilUnits) {
    const cap = calculateAvailableCapacityBpd({
      nominalCapacityBpd: unit.nominalCapacityBpd,
      effectiveReductionPct,
    });

    const [updatedUnit] = await tx
      .update(oilProductionUnits)
      .set({
        availableCapacityBpd: cap.availableCapacityBpd,
        version: sql`${oilProductionUnits.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(oilProductionUnits.workspaceId, workspaceId),
          eq(oilProductionUnits.id, unit.id)
        )
      )
      .returning();

    if (updatedUnit) {
      updatedOilUnits.push(updatedUnit);
    }
  }

  const linkedPowerUnits = await tx
    .select()
    .from(powerUnits)
    .where(
      and(
        eq(powerUnits.workspaceId, workspaceId),
        eq(powerUnits.primaryAssetId, asset.id)
      )
    )
    .for("update");

  for (const pUnit of linkedPowerUnits) {
    const pCap = calculateAvailableCapacityBpd({
      nominalCapacityBpd: pUnit.installedCapacityMw,
      effectiveReductionPct,
    });
    const newAvailMw = pCap.availableCapacityBpd;
    const availScaled = parseScaledDecimal(newAvailMw, 4);
    const currOutScaled = parseScaledDecimal(pUnit.currentOutputMw, 4);
    const clampedOut =
      currOutScaled > availScaled ? newAvailMw : pUnit.currentOutputMw;

    await tx
      .update(powerUnits)
      .set({
        availableCapacityMw: newAvailMw,
        currentOutputMw: clampedOut,
        version: sql`${powerUnits.version} + 1`,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(powerUnits.workspaceId, workspaceId),
          eq(powerUnits.id, pUnit.id)
        )
      );
  }

  return {
    asset: updatedAsset ?? asset,
    oilUnits: updatedOilUnits,
    effectiveReductionPct,
  };
}

export async function executeCorrectiveWorkOrder(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  workOrderId: string;
  input: {
    expectedVersion: number;
  };
}) {
  const { tx, ctx, workOrderId, input } = params;
  const wsId = ctx.workspace.id;

  const [wo] = await tx
    .select()
    .from(workOrders)
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, workOrderId)))
    .for("update")
    .limit(1);

  if (!wo) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Work order was not found in the active workspace.",
    });
  }

  if (wo.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Work order version conflict. Expected ${input.expectedVersion}, actual ${wo.version}.`,
    });
  }

  if (wo.status !== "APPROVED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Work order must be APPROVED before execution. Current status: "${wo.status}".`,
    });
  }

  const [updatedWo] = await tx
    .update(workOrders)
    .set({
      status: "IN_EXECUTION",
      version: wo.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, wo.id)))
    .returning();

  const availabilityKind =
    wo.orderType === "PREVENTIVE"
      ? ("PLANNED" as const)
      : ("UNPLANNED" as const);

  const [availabilityEvent] = await tx
    .insert(assetAvailabilityEvents)
    .values({
      workspaceId: wsId,
      assetId: wo.assetId,
      workOrderId: wo.id,
      availabilityKind,
      capacityReductionPct: wo.capacityImpactPct,
      startsAt: ctx.workspace.simulatedNow,
      endsAt: null,
      isActive: true,
    })
    .returning();

  const impactResult = await recalculateAssetAndOilUnitCapacity(
    tx,
    wsId,
    wo.assetId
  );

  return {
    before: wo,
    workOrder: updatedWo ?? wo,
    availabilityEvent: availabilityEvent ?? null,
    asset: impactResult.asset,
    oilUnit: impactResult.oilUnits[0] ?? null,
    effectiveReductionPct: impactResult.effectiveReductionPct,
  };
}

export async function completeCorrectiveWorkOrder(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  workOrderId: string;
  input: {
    expectedVersion: number;
  };
}) {
  const { tx, ctx, workOrderId, input } = params;
  const wsId = ctx.workspace.id;

  const [wo] = await tx
    .select()
    .from(workOrders)
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, workOrderId)))
    .for("update")
    .limit(1);

  if (!wo) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Work order was not found in the active workspace.",
    });
  }

  if (wo.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Work order version conflict. Expected ${input.expectedVersion}, actual ${wo.version}.`,
    });
  }

  if (wo.status !== "IN_EXECUTION") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Work order must be IN_EXECUTION before completion. Current status: "${wo.status}".`,
    });
  }

  const [updatedWo] = await tx
    .update(workOrders)
    .set({
      status: "COMPLETED",
      version: wo.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(workOrders.workspaceId, wsId), eq(workOrders.id, wo.id)))
    .returning();

  await tx
    .update(assetAvailabilityEvents)
    .set({
      isActive: false,
      endsAt: ctx.workspace.simulatedNow,
      version: sql`${assetAvailabilityEvents.version} + 1`,
    })
    .where(
      and(
        eq(assetAvailabilityEvents.workspaceId, wsId),
        eq(assetAvailabilityEvents.workOrderId, wo.id),
        eq(assetAvailabilityEvents.isActive, true)
      )
    );

  const impactResult = await recalculateAssetAndOilUnitCapacity(
    tx,
    wsId,
    wo.assetId
  );

  return {
    before: wo,
    workOrder: updatedWo ?? wo,
    asset: impactResult.asset,
    oilUnit: impactResult.oilUnits[0] ?? null,
    effectiveReductionPct: impactResult.effectiveReductionPct,
  };
}