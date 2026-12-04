import { randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { HesperiaTransaction } from "@/db";
import {
  assets,
  contracts,
  counterparties,
  gasMovements,
  gasStreams,
  marketIndices,
  oilMovements,
  oilTanks,
  powerCapacityReservations,
  powerUnits,
  schedules,
  trades,
} from "@/db/schema";
import type { AuthenticatedContext } from "@/platform/auth/session";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  calculateGasMovementMetrics,
  calculateOilThermalCorrection,
  computeScheduleDeviation,
  computeTradeNotionalMinor,
  formatScaledDecimal,
  OIL_CONSTANTS,
  parseScaledDecimal,
  resolveContractUnitPriceMinor,
  validatePowerReservation,
} from "@/platform/precision-kernel";

export async function updateMarketIndexQuote(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  indexId: string;
  input: {
    latestPriceMinor: number;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, indexId, input } = params;
  const wsId = ctx.workspace.id;

  const [idx] = await tx
    .select()
    .from(marketIndices)
    .where(and(eq(marketIndices.workspaceId, wsId), eq(marketIndices.id, indexId)))
    .for("update")
    .limit(1);

  if (!idx) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Market index was not found in the active workspace.",
    });
  }

  if (idx.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Market index version conflict. Expected ${input.expectedVersion}, actual ${idx.version}.`,
    });
  }

  const [updated] = await tx
    .update(marketIndices)
    .set({
      latestPriceMinor: input.latestPriceMinor,
      quotedAt: ctx.workspace.simulatedNow,
      version: idx.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(marketIndices.workspaceId, wsId), eq(marketIndices.id, idx.id)))
    .returning();

  if (!updated) {
    throw new Error("Failed to update market index quote.");
  }

  return { before: idx, after: updated };
}

export async function createTrade(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    contractId: string;
    quantity: string;
    deliveryWindowStart: string;
    deliveryWindowEnd: string;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [contract] = await tx
    .select()
    .from(contracts)
    .where(
      and(eq(contracts.workspaceId, wsId), eq(contracts.id, input.contractId))
    )
    .limit(1);

  if (!contract) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Contract was not found in the active workspace.",
    });
  }

  if (contract.status !== "ACTIVE") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Contract ${contract.contractNumber} is "${contract.status}" and cannot accept new trades.`,
    });
  }

  const [cp] = await tx
    .select()
    .from(counterparties)
    .where(
      and(
        eq(counterparties.workspaceId, wsId),
        eq(counterparties.id, contract.counterpartyId)
      )
    )
    .limit(1);

  if (!cp || !cp.isActive) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: "Counterparty is unavailable or inactive.",
    });
  }

  const wStart = new Date(input.deliveryWindowStart);
  const wEnd = new Date(input.deliveryWindowEnd);
  if (wEnd.getTime() <= wStart.getTime()) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "deliveryWindowEnd must be strictly after deliveryWindowStart.",
    });
  }

  if (
    wStart.getTime() < contract.validFrom.getTime() ||
    wEnd.getTime() > contract.validTo.getTime()
  ) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Delivery window must fall inside contract validity (${contract.validFrom.toISOString()} .. ${contract.validTo.toISOString()}).`,
    });
  }

  const qtyScaled = parseScaledDecimal(input.quantity, 4, "Trade quantity");
  const maxQtyScaled = parseScaledDecimal(
    contract.contractedQuantity,
    4,
    "Contracted quantity"
  );
  if (qtyScaled <= 0n || qtyScaled > maxQtyScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Trade quantity must be > 0 and <= contracted quantity (${contract.contractedQuantity} ${contract.quantityUnit}).`,
    });
  }

  let indexPriceMinor: number | null = null;
  if (contract.marketIndexId) {
    const [idx] = await tx
      .select()
      .from(marketIndices)
      .where(
        and(
          eq(marketIndices.workspaceId, wsId),
          eq(marketIndices.id, contract.marketIndexId)
        )
      )
      .limit(1);
    if (!idx) {
      throw new Error("Referenced market index missing.");
    }
    indexPriceMinor = idx.latestPriceMinor;
  }

  let unitPriceMinor: number;
  let notionalMinor: number;
  try {
    unitPriceMinor = resolveContractUnitPriceMinor({
      pricingModel: contract.pricingModel,
      fixedPriceMinor: contract.fixedPriceMinor,
      indexPriceMinor,
      spreadMinor: contract.spreadMinor,
    });
    notionalMinor = computeTradeNotionalMinor({
      unitPriceMinor,
      quantity: formatScaledDecimal(qtyScaled, 4),
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Failed to compute trade pricing.",
    });
  }

  if (cp.creditExposureMinor + notionalMinor > cp.creditLimitMinor) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Trade notional (${notionalMinor} minor) exceeds remaining credit limit for ${cp.code}.`,
    });
  }

  const tradeNumber = `TRD-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(trades)
    .values({
      workspaceId: wsId,
      contractId: contract.id,
      counterpartyId: cp.id,
      tradeNumber,
      commodity: contract.commodity,
      side: contract.side,
      pricingModel: contract.pricingModel,
      unitPriceMinor,
      currency: contract.currency,
      quantity: formatScaledDecimal(qtyScaled, 4),
      quantityUnit: contract.quantityUnit,
      notionalMinor,
      deliveryWindowStart: wStart,
      deliveryWindowEnd: wEnd,
      status: "PENDING_APPROVAL",
      requesterActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create trade.");
  }

  return created;
}

export async function reviewTrade(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  tradeId: string;
  input: {
    decision: "APPROVE" | "REJECT";
    expectedVersion: number;
    rejectionReason?: string;
  };
}) {
  const { tx, ctx, tradeId, input } = params;
  const wsId = ctx.workspace.id;

  const requiredPerm =
    input.decision === "APPROVE" ? "trade:approve" : "trade:reject";
  if (!ctx.permissions.has(requiredPerm)) {
    throw new HesperiaAppError({
      status: 403,
      code: "FORBIDDEN_RBAC",
      message: `Actor ${ctx.actor.employeeCode} (${ctx.role.code}) lacks permission: ${requiredPerm}.`,
    });
  }

  const [trade] = await tx
    .select()
    .from(trades)
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, tradeId)))
    .for("update")
    .limit(1);

  if (!trade) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Trade was not found in the active workspace.",
    });
  }

  if (trade.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Trade version conflict. Expected ${input.expectedVersion}, actual ${trade.version}.`,
    });
  }

  if (trade.status !== "PENDING_APPROVAL") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Trade in status "${trade.status}" cannot be reviewed.`,
    });
  }

  if (trade.requesterActorId === ctx.actor.id) {
    throw new HesperiaAppError({
      status: 403,
      code: "SOD_VIOLATION",
      message:
        "Separation of Duties violation: the trade requester cannot approve or reject their own trade.",
    });
  }

  if (input.decision === "APPROVE") {
    if (trade.notionalMinor > ctx.role.approvalLimitMinor) {
      throw new HesperiaAppError({
        status: 403,
        code: "APPROVAL_LIMIT_EXCEEDED",
        message: `Trade notional (${trade.notionalMinor} minor ${trade.currency}) exceeds role ${ctx.role.code} approval limit (${ctx.role.approvalLimitMinor} minor).`,
      });
    }

    const [cp] = await tx
      .select()
      .from(counterparties)
      .where(
        and(
          eq(counterparties.workspaceId, wsId),
          eq(counterparties.id, trade.counterpartyId)
        )
      )
      .for("update")
      .limit(1);

    if (!cp) {
      throw new Error("Counterparty missing during trade approval.");
    }

    if (cp.creditExposureMinor + trade.notionalMinor > cp.creditLimitMinor) {
      throw new HesperiaAppError({
        status: 409,
        code: "STATE_CONFLICT",
        message: `Credit limit exceeded for ${cp.code} under concurrent approvals.`,
      });
    }

    await tx
      .update(counterparties)
      .set({
        creditExposureMinor: cp.creditExposureMinor + trade.notionalMinor,
        version: cp.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(eq(counterparties.workspaceId, wsId), eq(counterparties.id, cp.id))
      );
  } else {
    if (!input.rejectionReason || input.rejectionReason.trim().length < 3) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message:
          "A rejection reason (minimum 3 characters) is required when rejecting a trade.",
      });
    }
  }

  const nextStatus = input.decision === "APPROVE" ? "CONFIRMED" : "REJECTED";

  const [updated] = await tx
    .update(trades)
    .set({
      status: nextStatus,
      approverActorId: ctx.actor.id,
      rejectionReason:
        input.decision === "REJECT"
          ? (input.rejectionReason?.trim() ?? null)
          : null,
      version: trade.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, trade.id)))
    .returning();

  if (!updated) {
    throw new Error("Failed to update trade review status.");
  }

  return { before: trade, after: updated };
}

/**
 * Workflow C — Concurrent physical/capacity allocation guarded by SELECT ... FOR UPDATE.
 */
export async function allocateScheduleFromTrade(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    tradeId: string;
    sourceEntityType: "OIL_TANK" | "GAS_STREAM" | "POWER_UNIT";
    sourceEntityId: string;
    scheduledQuantity: string;
    expectedTradeVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [trade] = await tx
    .select()
    .from(trades)
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, input.tradeId)))
    .for("update")
    .limit(1);

  if (!trade) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Trade was not found in the active workspace.",
    });
  }

  if (trade.version !== input.expectedTradeVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Trade version conflict. Expected ${input.expectedTradeVersion}, actual ${trade.version}.`,
    });
  }

  if (trade.status !== "CONFIRMED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Trade must be CONFIRMED before scheduling allocation. Current status: "${trade.status}".`,
    });
  }

  const expectedSourceMap = {
    OIL: "OIL_TANK",
    GAS: "GAS_STREAM",
    POWER: "POWER_UNIT",
  } as const;

  if (expectedSourceMap[trade.commodity] !== input.sourceEntityType) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Commodity "${trade.commodity}" cannot be allocated from source "${input.sourceEntityType}".`,
    });
  }

  const schedScaled = parseScaledDecimal(
    input.scheduledQuantity,
    4,
    "Scheduled quantity"
  );
  const tradeQtyScaled = parseScaledDecimal(trade.quantity, 4, "Trade quantity");
  if (schedScaled <= 0n || schedScaled > tradeQtyScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Scheduled quantity must be > 0 and <= trade quantity (${trade.quantity} ${trade.quantityUnit}).`,
    });
  }

  const schedQtyStr = formatScaledDecimal(schedScaled, 4);
  const scheduleNumber = `SCH-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
  let powerReservationId: string | null = null;

  if (input.sourceEntityType === "OIL_TANK") {
    const [tank] = await tx
      .select()
      .from(oilTanks)
      .where(
        and(
          eq(oilTanks.workspaceId, wsId),
          eq(oilTanks.id, input.sourceEntityId)
        )
      )
      .for("update")
      .limit(1);

    if (!tank) {
      throw new HesperiaAppError({
        status: 404,
        code: "NOT_FOUND",
        message: "Oil tank was not found in the active workspace.",
      });
    }

    if (trade.side === "SELL") {
      const phys = parseScaledDecimal(tank.physicalVolumeBbl, 4);
      const res = parseScaledDecimal(tank.reservedVolumeBbl, 4);
      const unreserved = phys - res;
      if (schedScaled > unreserved) {
        throw new HesperiaAppError({
          status: 409,
          code: "STATE_CONFLICT",
          message: `Insufficient unreserved oil in ${tank.code} (unreserved ${formatScaledDecimal(unreserved, 4)} bbl, requested ${schedQtyStr} bbl).`,
        });
      }

      await tx
        .update(oilTanks)
        .set({
          reservedVolumeBbl: formatScaledDecimal(res + schedScaled, 4),
          version: tank.version + 1,
          updatedAt: new Date(),
        })
        .where(and(eq(oilTanks.workspaceId, wsId), eq(oilTanks.id, tank.id)));
    } else {
      const pendingBuySchedules = await tx
        .select({ scheduledQuantity: schedules.scheduledQuantity })
        .from(schedules)
        .innerJoin(
          trades,
          and(
            eq(trades.workspaceId, schedules.workspaceId),
            eq(trades.id, schedules.tradeId)
          )
        )
        .where(
          and(
            eq(schedules.workspaceId, wsId),
            eq(schedules.sourceEntityType, "OIL_TANK"),
            eq(schedules.sourceEntityId, tank.id),
            eq(schedules.status, "SCHEDULED"),
            eq(trades.side, "BUY")
          )
        );

      let pendingInboundScaled = 0n;
      for (const s of pendingBuySchedules) {
        pendingInboundScaled += parseScaledDecimal(
          s.scheduledQuantity,
          4,
          "Pending scheduled quantity"
        );
      }

      const phys = parseScaledDecimal(tank.physicalVolumeBbl, 4);
      const capacity = parseScaledDecimal(tank.capacityBbl, 4);
      if (phys + pendingInboundScaled + schedScaled > capacity) {
        const remainingHeadroom = capacity - phys - pendingInboundScaled;
        const safeHeadroom = remainingHeadroom > 0n ? remainingHeadroom : 0n;
        throw new HesperiaAppError({
          status: 422,
          code: "VALIDATION_ERROR",
          message: `Inbound oil schedule exceeds tank capacity in ${tank.code} (available headroom ${formatScaledDecimal(safeHeadroom, 4)} bbl, requested ${schedQtyStr} bbl).`,
        });
      }
    }
  } else if (input.sourceEntityType === "GAS_STREAM") {
    const [stream] = await tx
      .select()
      .from(gasStreams)
      .where(
        and(
          eq(gasStreams.workspaceId, wsId),
          eq(gasStreams.id, input.sourceEntityId)
        )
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

    if (trade.side === "SELL") {
      const phys = parseScaledDecimal(stream.physicalVolumeSm3, 4);
      const res = parseScaledDecimal(stream.reservedVolumeSm3, 4);
      const unreserved = phys - res;
      if (schedScaled > unreserved) {
        throw new HesperiaAppError({
          status: 409,
          code: "STATE_CONFLICT",
          message: `Insufficient unreserved gas in ${stream.code} (unreserved ${formatScaledDecimal(unreserved, 4)} Sm3, requested ${schedQtyStr} Sm3).`,
        });
      }

      await tx
        .update(gasStreams)
        .set({
          reservedVolumeSm3: formatScaledDecimal(res + schedScaled, 4),
          version: stream.version + 1,
          updatedAt: new Date(),
        })
        .where(
          and(eq(gasStreams.workspaceId, wsId), eq(gasStreams.id, stream.id))
        );
    }
  } else {
    const [unit] = await tx
      .select()
      .from(powerUnits)
      .where(
        and(
          eq(powerUnits.workspaceId, wsId),
          eq(powerUnits.id, input.sourceEntityId)
        )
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

    const [linkedAsset] = await tx
      .select()
      .from(assets)
      .where(
        and(eq(assets.workspaceId, wsId), eq(assets.id, unit.primaryAssetId))
      )
      .limit(1);

    if (!linkedAsset) {
      throw new Error("Power unit primary asset missing.");
    }

    const activeRes = await tx
      .select()
      .from(powerCapacityReservations)
      .where(
        and(
          eq(powerCapacityReservations.workspaceId, wsId),
          eq(powerCapacityReservations.powerUnitId, unit.id),
          eq(powerCapacityReservations.status, "ACTIVE")
        )
      );

    const durationHours =
      (trade.deliveryWindowEnd.getTime() - trade.deliveryWindowStart.getTime()) /
      3_600_000;
    const reqMwh = Number(schedQtyStr);
    const reqMw = Number((reqMwh / durationHours).toFixed(4));

    try {
      validatePowerReservation({
        assetOperationalStatus: linkedAsset.operationalStatus,
        installedCapacityMw: Number(unit.installedCapacityMw),
        availableCapacityMw: Number(unit.availableCapacityMw),
        requestedMw: reqMw,
        requestedMwh: reqMwh,
        windowStart: trade.deliveryWindowStart,
        windowEnd: trade.deliveryWindowEnd,
        existingActiveReservations: activeRes.map((r) => ({
          reservedMw: Number(r.reservedMw),
          windowStart: r.windowStart,
          windowEnd: r.windowEnd,
        })),
      });
    } catch (err) {
      throw new HesperiaAppError({
        status: 409,
        code: "STATE_CONFLICT",
        message:
          err instanceof Error
            ? err.message
            : "Power capacity conflict during allocation.",
      });
    }

    const [pwrRes] = await tx
      .insert(powerCapacityReservations)
      .values({
        workspaceId: wsId,
        powerUnitId: unit.id,
        referenceCode: `TRD-RES-${scheduleNumber}`,
        reservedMw: reqMw.toFixed(4),
        reservedMwh: reqMwh.toFixed(4),
        windowStart: trade.deliveryWindowStart,
        windowEnd: trade.deliveryWindowEnd,
        status: "ACTIVE",
        actorId: ctx.actor.id,
        simulatedAt: ctx.workspace.simulatedNow,
      })
      .returning();

    if (!pwrRes) {
      throw new Error("Failed to create power reservation for schedule.");
    }
    powerReservationId = pwrRes.id;

    await tx
      .update(powerUnits)
      .set({
        version: unit.version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(powerUnits.workspaceId, wsId), eq(powerUnits.id, unit.id)));
  }

  const [createdSchedule] = await tx
    .insert(schedules)
    .values({
      workspaceId: wsId,
      tradeId: trade.id,
      scheduleNumber,
      sourceEntityType: input.sourceEntityType,
      sourceEntityId: input.sourceEntityId,
      scheduledQuantity: schedQtyStr,
      deliveredQuantity: "0.0000",
      deviationQuantity: "0.0000",
      quantityUnit: trade.quantityUnit,
      deliveryWindowStart: trade.deliveryWindowStart,
      deliveryWindowEnd: trade.deliveryWindowEnd,
      status: "SCHEDULED",
      powerReservationId,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedTrade] = await tx
    .update(trades)
    .set({
      status: "ALLOCATED",
      version: trade.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, trade.id)))
    .returning();

  if (!createdSchedule || !updatedTrade) {
    throw new Error("Failed to persist schedule allocation.");
  }

  return { schedule: createdSchedule, trade: updatedTrade };
}

/**
 * Workflow D — Physical delivery settlement, inventory deduction & deviation tracking.
 */
export async function deliverSchedule(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  scheduleId: string;
  input: {
    deliveredQuantity: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, scheduleId, input } = params;
  const wsId = ctx.workspace.id;

  const [sched] = await tx
    .select()
    .from(schedules)
    .where(and(eq(schedules.workspaceId, wsId), eq(schedules.id, scheduleId)))
    .for("update")
    .limit(1);

  if (!sched) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Schedule was not found in the active workspace.",
    });
  }

  if (sched.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Schedule version conflict. Expected ${input.expectedVersion}, actual ${sched.version}.`,
    });
  }

  if (sched.status !== "SCHEDULED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Schedule in status "${sched.status}" cannot be delivered.`,
    });
  }

  const [trade] = await tx
    .select()
    .from(trades)
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, sched.tradeId)))
    .for("update")
    .limit(1);

  if (!trade) {
    throw new Error("Parent trade missing during schedule delivery.");
  }

  let dev: ReturnType<typeof computeScheduleDeviation>;
  try {
    dev = computeScheduleDeviation({
      scheduledQuantity: sched.scheduledQuantity,
      deliveredQuantity: input.deliveredQuantity,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid delivered quantity.",
    });
  }

  const deliveredScaled = parseScaledDecimal(dev.deliveredQuantity, 4);
  const scheduledScaled = parseScaledDecimal(dev.scheduledQuantity, 4);

  if (deliveredScaled > scheduledScaled) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Delivered quantity (${dev.deliveredQuantity}) cannot exceed scheduled allocation (${dev.scheduledQuantity}).`,
    });
  }

  if (sched.sourceEntityType === "OIL_TANK") {
    const [tank] = await tx
      .select()
      .from(oilTanks)
      .where(
        and(
          eq(oilTanks.workspaceId, wsId),
          eq(oilTanks.id, sched.sourceEntityId)
        )
      )
      .for("update")
      .limit(1);

    if (!tank) {
      throw new Error("Source oil tank missing.");
    }

    const phys = parseScaledDecimal(tank.physicalVolumeBbl, 4);
    const res = parseScaledDecimal(tank.reservedVolumeBbl, 4);
    const capacity = parseScaledDecimal(tank.capacityBbl, 4);
    const nextPhys =
      trade.side === "SELL" ? phys - deliveredScaled : phys + deliveredScaled;
    const nextRes =
      trade.side === "SELL"
        ? res >= scheduledScaled
          ? res - scheduledScaled
          : 0n
        : res;

    if (nextPhys < 0n || nextPhys < nextRes) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: `Insufficient physical oil inventory in ${tank.code} (physical ${tank.physicalVolumeBbl} bbl).`,
      });
    }

    if (nextPhys > capacity) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: `Inbound delivery exceeds tank capacity (${tank.capacityBbl} bbl) in ${tank.code}.`,
      });
    }

    if (deliveredScaled > 0n) {
      const refTempC =
        tank.referenceTemp === "15C"
          ? OIL_CONSTANTS.INTERNAL_TEMP_REF_C
          : ((OIL_CONSTANTS.CONTRACT_ALT_TEMP_REF_F - 32) * 5) / 9;
      const thermal = calculateOilThermalCorrection({
        observedVolume: Number(dev.deliveredQuantity),
        observedUnit: "bbl",
        observedTempC: refTempC,
        apiGravity: Number(tank.apiGravity),
      });
      const governingVcfStr =
        tank.referenceTemp === "15C"
          ? thermal.vcfTo15C.toFixed(6)
          : thermal.vcfTo60F.toFixed(6);

      await tx.insert(oilMovements).values({
        workspaceId: wsId,
        oilTankId: tank.id,
        movementType: trade.side === "SELL" ? "DELIVERY" : "RECEIPT",
        observedVolume: dev.deliveredQuantity,
        observedUnit: "bbl",
        observedTempC: refTempC.toFixed(2),
        apiGravity: thermal.apiGravity.toFixed(2),
        densityKgM3: thermal.densityKgM3.toFixed(3),
        vcfFactor: governingVcfStr,
        volume15cBbl: thermal.volume15cBbl.toFixed(4),
        volume60fBbl: thermal.volume60fBbl.toFixed(4),
        sourceRef: sched.scheduleNumber,
        actorId: ctx.actor.id,
        simulatedAt: ctx.workspace.simulatedNow,
      });
    }

    await tx
      .update(oilTanks)
      .set({
        physicalVolumeBbl: formatScaledDecimal(nextPhys, 4),
        reservedVolumeBbl: formatScaledDecimal(nextRes, 4),
        version: tank.version + 1,
        updatedAt: new Date(),
      })
      .where(and(eq(oilTanks.workspaceId, wsId), eq(oilTanks.id, tank.id)));
  } else if (sched.sourceEntityType === "GAS_STREAM") {
    const [stream] = await tx
      .select()
      .from(gasStreams)
      .where(
        and(
          eq(gasStreams.workspaceId, wsId),
          eq(gasStreams.id, sched.sourceEntityId)
        )
      )
      .for("update")
      .limit(1);

    if (!stream) {
      throw new Error("Source gas stream missing.");
    }

    const phys = parseScaledDecimal(stream.physicalVolumeSm3, 4);
    const res = parseScaledDecimal(stream.reservedVolumeSm3, 4);
    const nextPhys =
      trade.side === "SELL" ? phys - deliveredScaled : phys + deliveredScaled;
    const nextRes =
      trade.side === "SELL"
        ? res >= scheduledScaled
          ? res - scheduledScaled
          : 0n
        : res;

    if (nextPhys < 0n || nextPhys < nextRes) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: `Insufficient physical gas inventory in ${stream.code} (physical ${stream.physicalVolumeSm3} Sm3).`,
      });
    }

    if (deliveredScaled > 0n) {
      const metrics = calculateGasMovementMetrics({
        volumeSm3: Number(dev.deliveredQuantity),
        pcsHhvMjPerSm3: Number(stream.pcsHhvMjPerSm3),
        composition: stream.compositionJson,
      });

      await tx.insert(gasMovements).values({
        workspaceId: wsId,
        gasStreamId: stream.id,
        movementType: trade.side === "SELL" ? "DELIVERY" : "RECEIPT",
        volumeSm3: metrics.volumeSm3,
        pcsHhvMjPerSm3: metrics.pcsHhvMjPerSm3,
        energyMj: metrics.energyMj,
        energyMmbtu: metrics.energyMmbtu,
        sourceRef: sched.scheduleNumber,
        actorId: ctx.actor.id,
        simulatedAt: ctx.workspace.simulatedNow,
      });
    }

    await tx
      .update(gasStreams)
      .set({
        physicalVolumeSm3: formatScaledDecimal(nextPhys, 4),
        reservedVolumeSm3: formatScaledDecimal(nextRes, 4),
        version: stream.version + 1,
        updatedAt: new Date(),
      })
      .where(
        and(eq(gasStreams.workspaceId, wsId), eq(gasStreams.id, stream.id))
      );
  } else if (sched.powerReservationId) {
    await tx
      .update(powerCapacityReservations)
      .set({
        status: "RELEASED",
      })
      .where(
        and(
          eq(powerCapacityReservations.workspaceId, wsId),
          eq(powerCapacityReservations.id, sched.powerReservationId)
        )
      );
  }

  const [updatedSchedule] = await tx
    .update(schedules)
    .set({
      deliveredQuantity: dev.deliveredQuantity,
      deviationQuantity: dev.deviationQuantity,
      status: dev.status,
      version: sched.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(schedules.workspaceId, wsId), eq(schedules.id, sched.id)))
    .returning();

  const [updatedTrade] = await tx
    .update(trades)
    .set({
      status: "DELIVERED",
      version: trade.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, trade.id)))
    .returning();

  if (!updatedSchedule || !updatedTrade) {
    throw new Error("Failed to persist schedule delivery.");
  }

  return { before: sched, schedule: updatedSchedule, trade: updatedTrade };
}