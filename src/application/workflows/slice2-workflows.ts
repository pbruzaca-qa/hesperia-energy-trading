import { randomBytes } from "node:crypto";
import { and, asc, eq, lte } from "drizzle-orm";
import type { HesperiaTransaction } from "@/db";
import {
  assets,
  facilities,
  gasMovements,
  gasStreams,
  inspections,
  oilMovements,
  oilTanks,
  powerCapacityReservations,
  powerGenerationRecords,
  powerUnits,
  preventivePlans,
  workOrders,
  workspaces,
  workspaceTemporalEvents,
} from "@/db/schema";
import type { AuthenticatedContext } from "@/platform/auth/session";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  calculateAvailabilityPct,
  calculateCapacityFactorPct,
  calculateGasMovementMetrics,
  calculateOilThermalCorrection,
  calculateThermalEfficiencyPct,
  calculateUtilizationPct,
  formatScaledDecimal,
  parseScaledDecimal,
  validatePowerReservation,
} from "@/platform/precision-kernel";

export async function recordOilMovement(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    oilTankId: string;
    movementType: "RECEIPT" | "PRODUCTION" | "DELIVERY" | "ADJUSTMENT";
    adjustmentDirection?: "INCREASE" | "DECREASE";
    observedVolume: string;
    observedUnit: "bbl" | "m3";
    observedTempC: string;
    apiGravity?: string;
    sourceRef: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [tank] = await tx
    .select()
    .from(oilTanks)
    .where(and(eq(oilTanks.workspaceId, wsId), eq(oilTanks.id, input.oilTankId)))
    .for("update")
    .limit(1);

  if (!tank) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Oil tank was not found in the active workspace.",
    });
  }

  if (tank.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Oil tank version conflict. Expected ${input.expectedVersion}, actual ${tank.version}.`,
    });
  }

  const obsVolNum = Number(input.observedVolume);
  const obsTempNum = Number(input.observedTempC);
  const apiNum = Number(input.apiGravity ?? tank.apiGravity);

  let thermal: ReturnType<typeof calculateOilThermalCorrection>;
  try {
    thermal = calculateOilThermalCorrection({
      observedVolume: obsVolNum,
      observedUnit: input.observedUnit,
      observedTempC: obsTempNum,
      apiGravity: apiNum,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid oil thermal parameters.",
    });
  }

  const standardBblDeltaStr =
    tank.referenceTemp === "15C"
      ? thermal.volume15cBbl.toFixed(4)
      : thermal.volume60fBbl.toFixed(4);
  const governingVcfStr =
    tank.referenceTemp === "15C"
      ? thermal.vcfTo15C.toFixed(6)
      : thermal.vcfTo60F.toFixed(6);

  const deltaScaled = parseScaledDecimal(standardBblDeltaStr, 4);
  const currentPhysicalScaled = parseScaledDecimal(tank.physicalVolumeBbl, 4);
  const reservedScaled = parseScaledDecimal(tank.reservedVolumeBbl, 4);
  const capacityScaled = parseScaledDecimal(tank.capacityBbl, 4);

  const isOutbound =
    input.movementType === "DELIVERY" ||
    (input.movementType === "ADJUSTMENT" &&
      input.adjustmentDirection === "DECREASE");

  const nextPhysicalScaled = isOutbound
    ? currentPhysicalScaled - deltaScaled
    : currentPhysicalScaled + deltaScaled;

  if (nextPhysicalScaled < 0n) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Insufficient physical oil inventory in ${tank.code} (available ${tank.physicalVolumeBbl} bbl).`,
    });
  }
  if (nextPhysicalScaled < reservedScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Delivery would violate reserved oil volume (${tank.reservedVolumeBbl} bbl) in ${tank.code}.`,
    });
  }
  if (nextPhysicalScaled > capacityScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Movement exceeds tank capacity (${tank.capacityBbl} bbl) in ${tank.code}.`,
    });
  }

  const nextPhysicalStr = formatScaledDecimal(nextPhysicalScaled, 4);

  const [movement] = await tx
    .insert(oilMovements)
    .values({
      workspaceId: wsId,
      oilTankId: tank.id,
      movementType: input.movementType,
      observedVolume: obsVolNum.toFixed(4),
      observedUnit: input.observedUnit,
      observedTempC: obsTempNum.toFixed(2),
      apiGravity: thermal.apiGravity.toFixed(2),
      densityKgM3: thermal.densityKgM3.toFixed(3),
      vcfFactor: governingVcfStr,
      volume15cBbl: thermal.volume15cBbl.toFixed(4),
      volume60fBbl: thermal.volume60fBbl.toFixed(4),
      sourceRef: input.sourceRef.trim(),
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedTank] = await tx
    .update(oilTanks)
    .set({
      physicalVolumeBbl: nextPhysicalStr,
      apiGravity: thermal.apiGravity.toFixed(2),
      densityKgM3: thermal.densityKgM3.toFixed(3),
      apiClassification: thermal.apiClassification,
      version: tank.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(oilTanks.workspaceId, wsId), eq(oilTanks.id, tank.id)))
    .returning();

  if (!movement || !updatedTank) {
    throw new Error("Failed to persist oil movement.");
  }

  return { before: tank, tank: updatedTank, movement };
}

export async function recordGasMovement(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    gasStreamId: string;
    movementType: "PRODUCTION" | "RECEIPT" | "DELIVERY" | "ADJUSTMENT";
    adjustmentDirection?: "INCREASE" | "DECREASE";
    volumeSm3: string;
    pcsHhvMjPerSm3?: string;
    composition?: Record<string, number>;
    sourceRef: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [stream] = await tx
    .select()
    .from(gasStreams)
    .where(
      and(eq(gasStreams.workspaceId, wsId), eq(gasStreams.id, input.gasStreamId))
    )
    .for("update")
    .limit(1);

  if (!stream) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Gas stream was not found in the active workspace.",
    });
  }

  if (stream.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Gas stream version conflict. Expected ${input.expectedVersion}, actual ${stream.version}.`,
    });
  }

  const volNum = Number(input.volumeSm3);
  const pcsNum = Number(input.pcsHhvMjPerSm3 ?? stream.pcsHhvMjPerSm3);
  const comp = input.composition ?? stream.compositionJson;

  let metrics: ReturnType<typeof calculateGasMovementMetrics>;
  try {
    metrics = calculateGasMovementMetrics({
      volumeSm3: volNum,
      pcsHhvMjPerSm3: pcsNum,
      composition: comp,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid gas quality or volume.",
    });
  }

  const deltaScaled = parseScaledDecimal(metrics.volumeSm3, 4);
  const currentPhysicalScaled = parseScaledDecimal(stream.physicalVolumeSm3, 4);
  const reservedScaled = parseScaledDecimal(stream.reservedVolumeSm3, 4);

  const isOutbound =
    input.movementType === "DELIVERY" ||
    (input.movementType === "ADJUSTMENT" &&
      input.adjustmentDirection === "DECREASE");

  const nextPhysicalScaled = isOutbound
    ? currentPhysicalScaled - deltaScaled
    : currentPhysicalScaled + deltaScaled;

  if (nextPhysicalScaled < 0n || nextPhysicalScaled < reservedScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Insufficient unreserved physical gas in ${stream.code} (physical ${stream.physicalVolumeSm3} Sm3, reserved ${stream.reservedVolumeSm3} Sm3).`,
    });
  }

  const [movement] = await tx
    .insert(gasMovements)
    .values({
      workspaceId: wsId,
      gasStreamId: stream.id,
      movementType: input.movementType,
      volumeSm3: metrics.volumeSm3,
      pcsHhvMjPerSm3: metrics.pcsHhvMjPerSm3,
      energyMj: metrics.energyMj,
      energyMmbtu: metrics.energyMmbtu,
      sourceRef: input.sourceRef.trim(),
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedStream] = await tx
    .update(gasStreams)
    .set({
      pcsHhvMjPerSm3: metrics.pcsHhvMjPerSm3,
      compositionJson: comp,
      physicalVolumeSm3: formatScaledDecimal(nextPhysicalScaled, 4),
      version: stream.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(gasStreams.workspaceId, wsId), eq(gasStreams.id, stream.id)))
    .returning();

  if (!movement || !updatedStream) {
    throw new Error("Failed to persist gas movement.");
  }

  return { before: stream, stream: updatedStream, movement };
}

export async function recordPowerGeneration(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    powerUnitId: string;
    periodStart: string;
    periodEnd: string;
    operatingHours: string;
    energyGeneratedMwh: string;
    thermalInputMwh?: string | null;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [unit] = await tx
    .select()
    .from(powerUnits)
    .where(
      and(eq(powerUnits.workspaceId, wsId), eq(powerUnits.id, input.powerUnitId))
    )
    .for("update")
    .limit(1);

  if (!unit) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Power unit was not found in the active workspace.",
    });
  }

  if (unit.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Power unit version conflict. Expected ${input.expectedVersion}, actual ${unit.version}.`,
    });
  }

  const [linkedAsset] = await tx
    .select()
    .from(assets)
    .where(
      and(eq(assets.workspaceId, wsId), eq(assets.id, unit.primaryAssetId))
    )
    .limit(1);

  if (!linkedAsset) {
    throw new Error("Linked power asset missing.");
  }

  const pStart = new Date(input.periodStart);
  const pEnd = new Date(input.periodEnd);
  if (pEnd.getTime() <= pStart.getTime()) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "periodEnd must be strictly after periodStart.",
    });
  }

  const periodHours = (pEnd.getTime() - pStart.getTime()) / 3_600_000;
  const operatingHoursNum = Number(input.operatingHours);
  const energyMwhNum = Number(input.energyGeneratedMwh);
  const availableMwNum = Number(unit.availableCapacityMw);
  const installedMwNum = Number(unit.installedCapacityMw);

  if (
    !Number.isFinite(operatingHoursNum) ||
    operatingHoursNum <= 0 ||
    operatingHoursNum > periodHours + 1e-6
  ) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Operating hours (${operatingHoursNum}) must be > 0 and <= period duration (${periodHours.toFixed(4)} h).`,
    });
  }

  if (linkedAsset.operationalStatus === "OUT_OF_SERVICE" && energyMwhNum > 0) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message:
        "Cannot record positive generation while primary asset is OUT_OF_SERVICE.",
    });
  }

  const maxDeliverableMwh = availableMwNum * operatingHoursNum;
  if (energyMwhNum > maxDeliverableMwh + 1e-6) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Energy generated (${energyMwhNum} MWh) exceeds available capacity output (${maxDeliverableMwh.toFixed(4)} MWh).`,
    });
  }

  const isThermal =
    unit.technologyType === "THERMAL_GAS" ||
    unit.technologyType === "THERMAL_OIL";

  let thermalEfficiencyPct: number | null = null;
  let thermalInputFormatted: string | null = null;

  if (input.thermalInputMwh !== undefined && input.thermalInputMwh !== null) {
    const thermalInNum = Number(input.thermalInputMwh);
    if (!isThermal) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: `Thermal input / thermal efficiency is not applicable to ${unit.technologyType} technology (Spec 17).`,
      });
    }
    try {
      thermalEfficiencyPct = calculateThermalEfficiencyPct({
        technologyType: unit.technologyType,
        electricalOutputMwh: energyMwhNum,
        thermalInputMwh: thermalInNum,
      });
      thermalInputFormatted = thermalInNum.toFixed(4);
    } catch (err) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message:
          err instanceof Error ? err.message : "Invalid thermal input energy.",
      });
    }
  }

  const avgPowerMw = Math.min(
    energyMwhNum / operatingHoursNum,
    availableMwNum
  );
  const availabilityPct = calculateAvailabilityPct({
    availableHours: operatingHoursNum,
    totalPeriodHours: periodHours,
  });
  const utilizationPct =
    availableMwNum > 0
      ? calculateUtilizationPct({
          utilizedPowerMw: avgPowerMw,
          availableCapacityMw: availableMwNum,
        })
      : 0;
  const capacityFactorPct = calculateCapacityFactorPct({
    energyGeneratedMwh: energyMwhNum,
    installedCapacityMw: installedMwNum,
    periodHours,
  });

  const [record] = await tx
    .insert(powerGenerationRecords)
    .values({
      workspaceId: wsId,
      powerUnitId: unit.id,
      periodStart: pStart,
      periodEnd: pEnd,
      operatingHours: operatingHoursNum.toFixed(4),
      energyGeneratedMwh: energyMwhNum.toFixed(4),
      thermalInputMwh: thermalInputFormatted,
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedUnit] = await tx
    .update(powerUnits)
    .set({
      currentOutputMw: avgPowerMw.toFixed(4),
      version: unit.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(powerUnits.workspaceId, wsId), eq(powerUnits.id, unit.id)))
    .returning();

  if (!record || !updatedUnit) {
    throw new Error("Failed to persist power generation record.");
  }

  return {
    before: unit,
    powerUnit: updatedUnit,
    record,
    metrics: {
      availabilityPct: Number(availabilityPct.toFixed(4)),
      utilizationPct: Number(utilizationPct.toFixed(4)),
      capacityFactorPct: Number(capacityFactorPct.toFixed(4)),
      thermalEfficiencyPct:
        thermalEfficiencyPct !== null
          ? Number(thermalEfficiencyPct.toFixed(4))
          : null,
    },
  };
}

export async function createPowerReservation(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    powerUnitId: string;
    referenceCode: string;
    reservedMw: string;
    reservedMwh: string;
    windowStart: string;
    windowEnd: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [unit] = await tx
    .select()
    .from(powerUnits)
    .where(
      and(eq(powerUnits.workspaceId, wsId), eq(powerUnits.id, input.powerUnitId))
    )
    .for("update")
    .limit(1);

  if (!unit) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Power unit was not found in the active workspace.",
    });
  }

  if (unit.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Power unit version conflict. Expected ${input.expectedVersion}, actual ${unit.version}.`,
    });
  }

  const [linkedAsset] = await tx
    .select()
    .from(assets)
    .where(
      and(eq(assets.workspaceId, wsId), eq(assets.id, unit.primaryAssetId))
    )
    .limit(1);

  if (!linkedAsset) {
    throw new Error("Linked power asset missing.");
  }

  const [existingRef] = await tx
    .select()
    .from(powerCapacityReservations)
    .where(
      and(
        eq(powerCapacityReservations.workspaceId, wsId),
        eq(powerCapacityReservations.referenceCode, input.referenceCode.trim())
      )
    )
    .limit(1);

  if (existingRef) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Power reservation reference "${input.referenceCode}" already exists in this workspace.`,
    });
  }

  const activeReservations = await tx
    .select()
    .from(powerCapacityReservations)
    .where(
      and(
        eq(powerCapacityReservations.workspaceId, wsId),
        eq(powerCapacityReservations.powerUnitId, unit.id),
        eq(powerCapacityReservations.status, "ACTIVE")
      )
    );

  const wStart = new Date(input.windowStart);
  const wEnd = new Date(input.windowEnd);
  const reqMw = Number(input.reservedMw);
  const reqMwh = Number(input.reservedMwh);

  let validation: ReturnType<typeof validatePowerReservation>;
  try {
    validation = validatePowerReservation({
      assetOperationalStatus: linkedAsset.operationalStatus,
      installedCapacityMw: Number(unit.installedCapacityMw),
      availableCapacityMw: Number(unit.availableCapacityMw),
      requestedMw: reqMw,
      requestedMwh: reqMwh,
      windowStart: wStart,
      windowEnd: wEnd,
      existingActiveReservations: activeReservations.map((r) => ({
        reservedMw: Number(r.reservedMw),
        windowStart: r.windowStart,
        windowEnd: r.windowEnd,
      })),
    });
  } catch (err) {
    const msg =
      err instanceof Error ? err.message : "Invalid power reservation.";
    const isStateConflict =
      linkedAsset.operationalStatus === "OUT_OF_SERVICE" ||
      msg.includes("exceeds available capacity");
    throw new HesperiaAppError({
      status: isStateConflict ? 409 : 422,
      code: isStateConflict ? "STATE_CONFLICT" : "VALIDATION_ERROR",
      message: msg,
    });
  }

  const [reservation] = await tx
    .insert(powerCapacityReservations)
    .values({
      workspaceId: wsId,
      powerUnitId: unit.id,
      referenceCode: input.referenceCode.trim(),
      reservedMw: reqMw.toFixed(4),
      reservedMwh: reqMwh.toFixed(4),
      windowStart: wStart,
      windowEnd: wEnd,
      status: "ACTIVE",
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  await tx
    .update(powerUnits)
    .set({
      version: unit.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(powerUnits.workspaceId, wsId), eq(powerUnits.id, unit.id)));

  if (!reservation) {
    throw new Error("Failed to create power reservation.");
  }

  return {
    reservation,
    peakConcurrentMwAfter: validation.peakConcurrentMwAfter,
    durationHours: validation.durationHours,
  };
}

export async function recordAssetInspection(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    facilityId: string;
    assetId: string;
    rating: "GOOD" | "FAIR" | "POOR" | "CRITICAL";
    findings: string;
    evidenceRef?: string | null;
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
      message: "Asset does not belong to the specified facility.",
    });
  }

  const [created] = await tx
    .insert(inspections)
    .values({
      workspaceId: wsId,
      facilityId: facility.id,
      assetId: asset.id,
      inspectorActorId: ctx.actor.id,
      rating: input.rating,
      findings: input.findings.trim(),
      evidenceRef: input.evidenceRef?.trim() || null,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to persist inspection record.");
  }

  return created;
}

export async function advanceSimulatedClock(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    targetSimulatedNow: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [ws] = await tx
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, wsId))
    .for("update")
    .limit(1);

  if (!ws) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Workspace was not found.",
    });
  }

  if (ws.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Workspace version conflict. Expected ${input.expectedVersion}, actual ${ws.version}.`,
    });
  }

  const targetDate = new Date(input.targetSimulatedNow);
  if (targetDate.getTime() <= ws.simulatedNow.getTime()) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Target simulated timestamp (${targetDate.toISOString()}) must be strictly after current simulated clock (${ws.simulatedNow.toISOString()}).`,
    });
  }

  const previousSimulatedNow = ws.simulatedNow;

  await tx
    .update(workspaces)
    .set({
      simulatedNow: targetDate,
      version: ws.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, wsId));

  const dueEvents = await tx
    .select()
    .from(workspaceTemporalEvents)
    .where(
      and(
        eq(workspaceTemporalEvents.workspaceId, wsId),
        eq(workspaceTemporalEvents.status, "PENDING"),
        lte(workspaceTemporalEvents.simulatedAt, targetDate)
      )
    )
    .orderBy(asc(workspaceTemporalEvents.simulatedAt))
    .for("update");

  const generatedWorkOrders = [];
  let processedCount = 0;

  for (const ev of dueEvents) {
    if (ev.eventType === "PREVENTIVE_PLAN_DUE") {
      const [plan] = await tx
        .select()
        .from(preventivePlans)
        .where(
          and(
            eq(preventivePlans.workspaceId, wsId),
            eq(preventivePlans.id, ev.entityId)
          )
        )
        .for("update")
        .limit(1);

      if (plan && plan.isActive) {
        const orderNumber = `PMWO-${ws.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
        const [pmWo] = await tx
          .insert(workOrders)
          .values({
            workspaceId: wsId,
            facilityId: plan.facilityId,
            assetId: plan.assetId,
            alarmId: null,
            orderNumber,
            orderType: "PREVENTIVE",
            priority: plan.defaultPriority,
            status: "PENDING_APPROVAL",
            title: `[PM ${plan.code}] ${plan.title}`,
            description: plan.description,
            capacityImpactPct: plan.capacityImpactPct,
            requesterActorId: ctx.actor.id,
            simulatedAt: ev.simulatedAt,
          })
          .returning();

        if (pmWo) {
          generatedWorkOrders.push(pmWo);
        }

        const nextDue = new Date(
          ev.simulatedAt.getTime() + plan.intervalDays * 24 * 3_600_000
        );

        await tx
          .update(preventivePlans)
          .set({
            lastExecutedAt: ev.simulatedAt,
            nextDueAt: nextDue,
            version: plan.version + 1,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(preventivePlans.workspaceId, wsId),
              eq(preventivePlans.id, plan.id)
            )
          );

        await tx.insert(workspaceTemporalEvents).values({
          workspaceId: wsId,
          eventType: "PREVENTIVE_PLAN_DUE",
          entityType: "preventive_plan",
          entityId: plan.id,
          payload: ev.payload,
          status: "PENDING",
          simulatedAt: nextDue,
        });
      }
    }

    await tx
      .update(workspaceTemporalEvents)
      .set({
        status: "PROCESSED",
        processedAt: targetDate,
      })
      .where(eq(workspaceTemporalEvents.id, ev.id));

    processedCount += 1;
  }

  return {
    previousSimulatedNow: previousSimulatedNow.toISOString(),
    currentSimulatedNow: targetDate.toISOString(),
    workspaceVersion: ws.version + 1,
    processedEventsCount: processedCount,
    generatedWorkOrders,
  };
}