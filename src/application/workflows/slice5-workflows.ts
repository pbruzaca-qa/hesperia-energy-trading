import {
  computeDeterministicStaleBpd,
  computeDeterministicStaleExposureMinor,
} from "@/platform/qa-lab/fault-injection";
import { createHash, randomBytes } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { HesperiaDb, HesperiaTransaction } from "@/db";
import {
  assetAvailabilityEvents,
  assets,
  auditLogs,
  budgets,
  chartOfAccounts,
  costCenters,
  counterparties,
  documentVersions,
  documents,
  facilities,
  gasStreams,
  goodsReceipts,
  hseIncidents,
  invoices,
  journalLines,
  oilProductionUnits,
  oilTanks,
  powerCapacityReservations,
  powerUnits,
  purchaseOrders,
  purchaseRequisitions,
  qaExecutions,
  riskAssessments,
  spareParts,
  suppliers,
  telemetryPoints,
  trades,
  workOrders,
  workspaces,
} from "@/db/schema";
import type { AuthenticatedContext } from "@/platform/auth/session";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  calculateMtbfAndMttr,
  calculateOverlapSafeDowntimeHours,
  computeDocumentChecksumSha256,
  computeProcurementEstimateMinor,
  computeRiskScore,
  formatScaledDecimal,
  generateExploratoryAnomaly,
  parseScaledDecimal,
} from "@/platform/precision-kernel";
import { recordTelemetryAndEvaluateAlarm } from "./slice1-workflows";

const DEFAULT_PROCUREMENT_ACCOUNT_CODE = "5000";

function roundHalfUpBigInt(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }
  const q = numerator / denominator;
  const r = numerator % denominator;
  return r * 2n >= denominator ? q + 1n : q;
}

async function resolveProcurementBudgetRow(params: {
  tx: HesperiaTransaction;
  wsId: string;
  costCenterId: string;
  fiscalYear: number;
}) {
  const { tx, wsId, costCenterId, fiscalYear } = params;

  const [defaultAcc] = await tx
    .select({ id: chartOfAccounts.id })
    .from(chartOfAccounts)
    .where(
      and(
        eq(chartOfAccounts.workspaceId, wsId),
        eq(chartOfAccounts.code, DEFAULT_PROCUREMENT_ACCOUNT_CODE),
        eq(chartOfAccounts.accountType, "EXPENSE"),
        eq(chartOfAccounts.isActive, true)
      )
    )
    .limit(1);

  if (defaultAcc) {
    const [preferredBudget] = await tx
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, wsId),
          eq(budgets.costCenterId, costCenterId),
          eq(budgets.accountId, defaultAcc.id),
          eq(budgets.fiscalYear, fiscalYear)
        )
      )
      .for("update")
      .limit(1);

    if (preferredBudget) {
      return preferredBudget;
    }
  }

  const expenseCandidates = await tx
    .select({ id: budgets.id })
    .from(budgets)
    .innerJoin(
      chartOfAccounts,
      and(
        eq(chartOfAccounts.id, budgets.accountId),
        eq(chartOfAccounts.workspaceId, wsId)
      )
    )
    .where(
      and(
        eq(budgets.workspaceId, wsId),
        eq(budgets.costCenterId, costCenterId),
        eq(budgets.fiscalYear, fiscalYear),
        eq(chartOfAccounts.accountType, "EXPENSE"),
        eq(chartOfAccounts.isActive, true)
      )
    );

  if (expenseCandidates.length === 1 && expenseCandidates[0]) {
    const [resolvedBudget] = await tx
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, wsId),
          eq(budgets.id, expenseCandidates[0].id)
        )
      )
      .for("update")
      .limit(1);

    if (resolvedBudget) {
      return resolvedBudget;
    }
  }

  if (expenseCandidates.length > 1) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Ambiguous procurement budget configuration: multiple EXPENSE budget rows exist for cost center ${costCenterId} in fiscal year ${fiscalYear}, and default account "${DEFAULT_PROCUREMENT_ACCOUNT_CODE}" was not matched.`,
    });
  }

  throw new HesperiaAppError({
    status: 409,
    code: "STATE_CONFLICT",
    message: `Missing procurement budget configuration: no EXPENSE budget row found for cost center ${costCenterId} in fiscal year ${fiscalYear}.`,
  });
}

export async function createPurchaseRequisition(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    costCenterId: string;
    sparePartId: string;
    quantity: string;
    justification: string;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [cc] = await tx
    .select()
    .from(costCenters)
    .where(
      and(eq(costCenters.workspaceId, wsId), eq(costCenters.id, input.costCenterId))
    )
    .limit(1);

  if (!cc) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Cost center was not found in the active workspace.",
    });
  }

  const [part] = await tx
    .select()
    .from(spareParts)
    .where(
      and(eq(spareParts.workspaceId, wsId), eq(spareParts.id, input.sparePartId))
    )
    .limit(1);

  if (!part) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Spare part was not found in the active workspace.",
    });
  }

  let normalizedQty: string;
  let estimatedAmountMinor: number;
  try {
    const qtyScaled = parseScaledDecimal(
      input.quantity,
      4,
      "Requisition quantity"
    );
    normalizedQty = formatScaledDecimal(qtyScaled, 4);
    estimatedAmountMinor = computeProcurementEstimateMinor({
      quantity: normalizedQty,
      unitCostMinor: part.unitCostMinor,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error
          ? err.message
          : "Invalid purchase requisition quantity.",
    });
  }

  const prNumber = `PR-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(purchaseRequisitions)
    .values({
      workspaceId: wsId,
      prNumber,
      costCenterId: cc.id,
      sparePartId: part.id,
      quantity: normalizedQty,
      estimatedAmountMinor,
      currency: part.currency,
      justification: input.justification.trim(),
      status: "PENDING_APPROVAL",
      requesterActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create purchase requisition.");
  }

  return created;
}

export async function reviewPurchaseRequisition(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  requisitionId: string;
  input: {
    decision: "APPROVE" | "REJECT";
    expectedVersion: number;
    rejectionReason?: string;
  };
}) {
  const { tx, ctx, requisitionId, input } = params;
  const wsId = ctx.workspace.id;

  const [pr] = await tx
    .select()
    .from(purchaseRequisitions)
    .where(
      and(
        eq(purchaseRequisitions.workspaceId, wsId),
        eq(purchaseRequisitions.id, requisitionId)
      )
    )
    .for("update")
    .limit(1);

  if (!pr) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Purchase requisition was not found in the active workspace.",
    });
  }

  if (pr.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Purchase requisition version conflict. Expected ${input.expectedVersion}, actual ${pr.version}.`,
    });
  }

  if (pr.status !== "PENDING_APPROVAL") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Purchase requisition in status "${pr.status}" cannot be reviewed.`,
    });
  }

  if (pr.requesterActorId === ctx.actor.id) {
    throw new HesperiaAppError({
      status: 403,
      code: "SOD_VIOLATION",
      message:
        "Separation of Duties violation: the requester cannot approve or reject their own purchase requisition.",
    });
  }

  if (
    input.decision === "APPROVE" &&
    pr.estimatedAmountMinor > ctx.role.approvalLimitMinor
  ) {
    throw new HesperiaAppError({
      status: 403,
      code: "APPROVAL_LIMIT_EXCEEDED",
      message: `Requisition estimate (${pr.estimatedAmountMinor} minor ${pr.currency}) exceeds role ${ctx.role.code} approval limit (${ctx.role.approvalLimitMinor} minor).`,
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
        "A rejection reason (minimum 3 characters) is required when rejecting a requisition.",
    });
  }

  const nextStatus = input.decision === "APPROVE" ? "APPROVED" : "REJECTED";

  const [updated] = await tx
    .update(purchaseRequisitions)
    .set({
      status: nextStatus,
      approverActorId: ctx.actor.id,
      rejectionReason:
        input.decision === "REJECT"
          ? (input.rejectionReason?.trim() ?? null)
          : null,
      version: pr.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(purchaseRequisitions.workspaceId, wsId),
        eq(purchaseRequisitions.id, pr.id)
      )
    )
    .returning();

  if (!updated) {
    throw new Error("Failed to update purchase requisition review status.");
  }

  return { before: pr, after: updated };
}

export async function createPurchaseOrder(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    purchaseRequisitionId: string;
    supplierId: string;
    quoteReference: string;
    expectedPrVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [pr] = await tx
    .select()
    .from(purchaseRequisitions)
    .where(
      and(
        eq(purchaseRequisitions.workspaceId, wsId),
        eq(purchaseRequisitions.id, input.purchaseRequisitionId)
      )
    )
    .for("update")
    .limit(1);

  if (!pr) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Purchase requisition was not found in the active workspace.",
    });
  }

  if (pr.version !== input.expectedPrVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Purchase requisition version conflict. Expected ${input.expectedPrVersion}, actual ${pr.version}.`,
    });
  }

  if (pr.status !== "APPROVED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Purchase requisition must be APPROVED before issuing a PO. Current status: "${pr.status}".`,
    });
  }

  const [supplier] = await tx
    .select()
    .from(suppliers)
    .where(
      and(eq(suppliers.workspaceId, wsId), eq(suppliers.id, input.supplierId))
    )
    .limit(1);

  if (!supplier) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Supplier was not found in the active workspace.",
    });
  }

  if (!supplier.isActive) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Supplier ${supplier.code} is inactive.`,
    });
  }

  const fiscalYear = ctx.workspace.simulatedNow.getUTCFullYear();
  const budgetRow = await resolveProcurementBudgetRow({
    tx,
    wsId,
    costCenterId: pr.costCenterId,
    fiscalYear,
  });

  const nextTotalUsed =
    budgetRow.committedMinor +
    budgetRow.actualMinor +
    pr.estimatedAmountMinor;
  if (nextTotalUsed > budgetRow.allocatedMinor) {
    const remaining =
      budgetRow.allocatedMinor -
      budgetRow.committedMinor -
      budgetRow.actualMinor;
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `PO commitment (${pr.estimatedAmountMinor} minor) exceeds remaining budget (${Math.max(0, remaining)} minor).`,
    });
  }

  await tx
    .update(budgets)
    .set({
      committedMinor: budgetRow.committedMinor + pr.estimatedAmountMinor,
      version: budgetRow.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(budgets.workspaceId, wsId), eq(budgets.id, budgetRow.id)));

  const poNumber = `PO-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [po] = await tx
    .insert(purchaseOrders)
    .values({
      workspaceId: wsId,
      poNumber,
      purchaseRequisitionId: pr.id,
      supplierId: supplier.id,
      sparePartId: pr.sparePartId,
      costCenterId: pr.costCenterId,
      quoteReference: input.quoteReference.trim(),
      orderedQuantity: pr.quantity,
      receivedQuantity: "0.0000",
      totalAmountMinor: pr.estimatedAmountMinor,
      currency: pr.currency,
      status: "OPEN",
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedPr] = await tx
    .update(purchaseRequisitions)
    .set({
      status: "CONVERTED_TO_PO",
      version: pr.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(purchaseRequisitions.workspaceId, wsId),
        eq(purchaseRequisitions.id, pr.id)
      )
    )
    .returning();

  if (!po || !updatedPr) {
    throw new Error("Failed to create purchase order.");
  }

  return { purchaseOrder: po, requisition: updatedPr };
}

export async function receivePurchaseOrderGoods(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  purchaseOrderId: string;
  input: {
    receivedQuantity: string;
    logisticsTrackingRef: string;
    logisticsStatus: "IN_TRANSIT" | "DELIVERED_TO_SITE" | "INSPECTED";
    expectedVersion: number;
  };
}) {
  const { tx, ctx, purchaseOrderId, input } = params;
  const wsId = ctx.workspace.id;

  const [po] = await tx
    .select()
    .from(purchaseOrders)
    .where(
      and(
        eq(purchaseOrders.workspaceId, wsId),
        eq(purchaseOrders.id, purchaseOrderId)
      )
    )
    .for("update")
    .limit(1);

  if (!po) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Purchase order was not found in the active workspace.",
    });
  }

  if (po.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Purchase order version conflict. Expected ${input.expectedVersion}, actual ${po.version}.`,
    });
  }

  if (po.status !== "OPEN" && po.status !== "PARTIALLY_RECEIVED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Purchase order in status "${po.status}" cannot receive goods.`,
    });
  }

  let recvScaled: bigint;
  try {
    recvScaled = parseScaledDecimal(
      input.receivedQuantity,
      4,
      "Received quantity"
    );
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid received quantity.",
    });
  }

  if (recvScaled <= 0n) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Received quantity must be strictly positive.",
    });
  }

  const orderedScaled = parseScaledDecimal(po.orderedQuantity, 4);
  const prevRecvScaled = parseScaledDecimal(po.receivedQuantity, 4);
  const nextRecvScaled = prevRecvScaled + recvScaled;

  if (nextRecvScaled > orderedScaled) {
    const remaining = orderedScaled - prevRecvScaled;
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Received quantity (${formatScaledDecimal(recvScaled, 4)}) exceeds remaining PO balance (${formatScaledDecimal(remaining, 4)}).`,
    });
  }

  const [part] = await tx
    .select()
    .from(spareParts)
    .where(
      and(eq(spareParts.workspaceId, wsId), eq(spareParts.id, po.sparePartId))
    )
    .for("update")
    .limit(1);

  if (!part) {
    throw new Error("Referenced spare part missing during goods receipt.");
  }

  const fiscalYear = ctx.workspace.simulatedNow.getUTCFullYear();
  const budgetRow = await resolveProcurementBudgetRow({
    tx,
    wsId,
    costCenterId: po.costCenterId,
    fiscalYear,
  });

  const receiptNumber = `GR-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;
  const normalizedRecv = formatScaledDecimal(recvScaled, 4);

  const [receipt] = await tx
    .insert(goodsReceipts)
    .values({
      workspaceId: wsId,
      receiptNumber,
      purchaseOrderId: po.id,
      sparePartId: part.id,
      receivedQuantity: normalizedRecv,
      logisticsTrackingRef: input.logisticsTrackingRef.trim(),
      logisticsStatus: input.logisticsStatus,
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const currentStockScaled = parseScaledDecimal(part.stockQuantity, 4);
  const [updatedPart] = await tx
    .update(spareParts)
    .set({
      stockQuantity: formatScaledDecimal(currentStockScaled + recvScaled, 4),
      version: part.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(spareParts.workspaceId, wsId), eq(spareParts.id, part.id)))
    .returning();

  const nextPoStatus =
    nextRecvScaled === orderedScaled
      ? ("RECEIVED" as const)
      : ("PARTIALLY_RECEIVED" as const);

  const [updatedPo] = await tx
    .update(purchaseOrders)
    .set({
      receivedQuantity: formatScaledDecimal(nextRecvScaled, 4),
      status: nextPoStatus,
      version: po.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(purchaseOrders.workspaceId, wsId), eq(purchaseOrders.id, po.id)))
    .returning();

  const receivedValueMinor = Number(
    roundHalfUpBigInt(
      BigInt(po.totalAmountMinor) * recvScaled,
      orderedScaled
    )
  );
  const releaseCommitted = Math.min(
    budgetRow.committedMinor,
    receivedValueMinor
  );

  await tx
    .update(budgets)
    .set({
      committedMinor: budgetRow.committedMinor - releaseCommitted,
      actualMinor: budgetRow.actualMinor + receivedValueMinor,
      version: budgetRow.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(budgets.workspaceId, wsId), eq(budgets.id, budgetRow.id)));

  if (!receipt || !updatedPart || !updatedPo) {
    throw new Error("Failed to complete goods receipt.");
  }

  return {
    before: po,
    purchaseOrder: updatedPo,
    receipt,
    sparePart: updatedPart,
  };
}

export async function recordRiskAssessment(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    facilityId: string;
    code: string;
    title: string;
    category: string;
    likelihoodScore: number;
    impactScore: number;
    mitigationPlan: string;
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

  const [existing] = await tx
    .select()
    .from(riskAssessments)
    .where(
      and(
        eq(riskAssessments.workspaceId, wsId),
        eq(riskAssessments.code, input.code.trim())
      )
    )
    .limit(1);

  if (existing) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Risk assessment code "${input.code}" already exists in this workspace.`,
    });
  }

  let scoreInfo: ReturnType<typeof computeRiskScore>;
  try {
    scoreInfo = computeRiskScore({
      likelihoodScore: input.likelihoodScore,
      impactScore: input.impactScore,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: err instanceof Error ? err.message : "Invalid risk scores.",
    });
  }

  const [created] = await tx
    .insert(riskAssessments)
    .values({
      workspaceId: wsId,
      facilityId: facility.id,
      code: input.code.trim(),
      title: input.title.trim(),
      category: input.category.trim(),
      likelihoodScore: scoreInfo.likelihoodScore,
      impactScore: scoreInfo.impactScore,
      riskScore: scoreInfo.riskScore,
      mitigationPlan: input.mitigationPlan.trim(),
      status: "OPEN",
      ownerActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to insert risk assessment.");
  }

  return created;
}

export async function recordHseIncident(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    facilityId: string;
    assetId?: string | null;
    severity: "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";
    category: string;
    description: string;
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

  if (input.assetId) {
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
  }

  const incidentNumber = `HSE-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(hseIncidents)
    .values({
      workspaceId: wsId,
      incidentNumber,
      facilityId: facility.id,
      assetId: input.assetId ?? null,
      severity: input.severity,
      category: input.category.trim(),
      description: input.description.trim(),
      status: "REPORTED",
      reportedByActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to insert HSE incident.");
  }

  return created;
}

export async function addDocumentVersion(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    documentId: string;
    contentSummary: string;
    expectedVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [doc] = await tx
    .select()
    .from(documents)
    .where(
      and(eq(documents.workspaceId, wsId), eq(documents.id, input.documentId))
    )
    .for("update")
    .limit(1);

  if (!doc) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Document was not found in the active workspace.",
    });
  }

  if (doc.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Document version conflict. Expected ${input.expectedVersion}, actual ${doc.version}.`,
    });
  }

  let checksumSha256: string;
  try {
    checksumSha256 = computeDocumentChecksumSha256(input.contentSummary);
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid document content summary.",
    });
  }

  const nextDocVersion = doc.currentVersion + 1;

  const [versionRow] = await tx
    .insert(documentVersions)
    .values({
      workspaceId: wsId,
      documentId: doc.id,
      versionNumber: nextDocVersion,
      contentSummary: input.contentSummary.trim(),
      checksumSha256,
      authorActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  const [updatedDoc] = await tx
    .update(documents)
    .set({
      currentVersion: nextDocVersion,
      version: doc.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(documents.workspaceId, wsId), eq(documents.id, doc.id)))
    .returning();

  if (!versionRow || !updatedDoc) {
    throw new Error("Failed to append document version.");
  }

  return { before: doc, document: updatedDoc, versionRow };
}

export async function triggerExploratoryScenario(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    seed: string;
    stepIndex: number;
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

  let scenario: ReturnType<typeof generateExploratoryAnomaly>;
  try {
    scenario = generateExploratoryAnomaly({
      seed: input.seed,
      stepIndex: input.stepIndex,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid exploratory seed input.",
    });
  }

  await tx
    .update(workspaces)
    .set({
      exploratoryModeEnabled: true,
      exploratorySeed: scenario.seed,
      version: ws.version + 1,
      updatedAt: new Date(),
    })
    .where(eq(workspaces.id, wsId));

  const [point] = await tx
    .select()
    .from(telemetryPoints)
    .where(eq(telemetryPoints.workspaceId, wsId))
    .limit(1);

  if (!point) {
    throw new Error("Expected primary telemetry point in workspace.");
  }

  const telemetryOutcome = await recordTelemetryAndEvaluateAlarm({
    tx,
    ctx,
    input: {
      telemetryPointId: point.id,
      value: scenario.vibrationValue,
      unit: point.unit,
      quality: scenario.quality,
      sourceRef: `EXPLORATORY:${scenario.seed}#${scenario.stepIndex}`,
    },
  });

  const [qaExec] = await tx
    .insert(qaExecutions)
    .values({
      workspaceId: wsId,
      scenario: `EXPLORATORY_${scenario.anomalyType}`,
      executionMode: "EXPLORATORY",
      step: `SEED_${scenario.seed}_STEP_${scenario.stepIndex}`,
      outcome: "EXECUTED",
      defectType: scenario.anomalyType,
      severity: scenario.severity,
      oracleResult: telemetryOutcome.note,
      evidence: {
        seed: scenario.seed,
        stepIndex: scenario.stepIndex,
        anomalyType: scenario.anomalyType,
        vibrationValue: scenario.vibrationValue,
        quality: scenario.quality,
        alarmState: telemetryOutcome.alarm?.state ?? null,
      },
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  return {
    scenario,
    telemetryOutcome,
    qaExecution: qaExec ?? null,
    exploratorySeed: scenario.seed,
  };
}

export async function recordQaExecution(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    scenario: string;
    executionMode: string;
    step: string;
    outcome: string;
    defectType?: string | null;
    severity?: string | null;
    oracleResult?: string | null;
    evidence?: Record<string, unknown> | null;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [created] = await tx
    .insert(qaExecutions)
    .values({
      workspaceId: wsId,
      scenario: input.scenario.trim(),
      executionMode: input.executionMode.trim(),
      step: input.step.trim(),
      outcome: input.outcome.trim(),
      defectType: input.defectType?.trim() || null,
      severity: input.severity?.trim() || null,
      oracleResult: input.oracleResult?.trim() || null,
      evidence: input.evidence ?? null,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to insert QA execution record.");
  }

  return created;
}

export async function buildWorkspaceBiReport(
  db: HesperiaDb,
  ctx: AuthenticatedContext,
  options?: { simulateStaleBalance?: boolean }
) {
  const wsId = ctx.workspace.id;

  const [
    wsRows,
    assetRows,
    woRows,
    availRows,
    oilUnitRows,
    oilTankRows,
    gasStreamRows,
    powerUnitRows,
    powerResRows,
    tradeRows,
    cpRows,
    invoiceRows,
    journalLineRows,
    budgetRows,
    partRows,
    poRows,
    riskRows,
    hseRows,
    docRows,
    qaExecRows,
    auditRows,
  ] = await Promise.all([
    db.select().from(workspaces).where(eq(workspaces.id, wsId)).limit(1),
    db.select().from(assets).where(eq(assets.workspaceId, wsId)),
    db.select().from(workOrders).where(eq(workOrders.workspaceId, wsId)),
    db
      .select()
      .from(assetAvailabilityEvents)
      .where(eq(assetAvailabilityEvents.workspaceId, wsId)),
    db
      .select()
      .from(oilProductionUnits)
      .where(eq(oilProductionUnits.workspaceId, wsId)),
    db.select().from(oilTanks).where(eq(oilTanks.workspaceId, wsId)),
    db.select().from(gasStreams).where(eq(gasStreams.workspaceId, wsId)),
    db.select().from(powerUnits).where(eq(powerUnits.workspaceId, wsId)),
    db
      .select()
      .from(powerCapacityReservations)
      .where(
        and(
          eq(powerCapacityReservations.workspaceId, wsId),
          eq(powerCapacityReservations.status, "ACTIVE")
        )
      ),
    db.select().from(trades).where(eq(trades.workspaceId, wsId)),
    db
      .select()
      .from(counterparties)
      .where(eq(counterparties.workspaceId, wsId)),
    db.select().from(invoices).where(eq(invoices.workspaceId, wsId)),
    db.select().from(journalLines).where(eq(journalLines.workspaceId, wsId)),
    db.select().from(budgets).where(eq(budgets.workspaceId, wsId)),
    db.select().from(spareParts).where(eq(spareParts.workspaceId, wsId)),
    db
      .select()
      .from(purchaseOrders)
      .where(eq(purchaseOrders.workspaceId, wsId)),
    db
      .select()
      .from(riskAssessments)
      .where(eq(riskAssessments.workspaceId, wsId)),
    db.select().from(hseIncidents).where(eq(hseIncidents.workspaceId, wsId)),
    db.select().from(documents).where(eq(documents.workspaceId, wsId)),
    db.select().from(qaExecutions).where(eq(qaExecutions.workspaceId, wsId)),
    db.select().from(auditLogs).where(eq(auditLogs.workspaceId, wsId)),
  ]);

  const wsRow = wsRows[0];
  const resetEpoch = wsRow?.resetEpoch ?? ctx.workspace.resetEpoch;
  const periodEnd = wsRow?.simulatedNow ?? ctx.workspace.simulatedNow;
  const periodStart = new Date(periodEnd.getTime() - 30 * 24 * 3_600_000);

  const downtimeWindows = availRows
    .map((ev) => ({
      startsAt: ev.startsAt,
      endsAt: ev.endsAt ?? periodEnd,
    }))
    .filter((w) => w.endsAt.getTime() > w.startsAt.getTime());

  const downtimeHours = calculateOverlapSafeDowntimeHours({
    windows: downtimeWindows,
    periodStart,
    periodEnd,
  });
  const operatingHours = Math.max(0, 720 - downtimeHours);
  const correctiveOrders = woRows.filter((w) => w.orderType === "CORRECTIVE");
  const completedCorrective = correctiveOrders.filter(
    (w) => w.status === "COMPLETED"
  );

  const reliability = calculateMtbfAndMttr({
    operatingHours,
    failureCount: correctiveOrders.length,
    totalRepairHours: downtimeHours,
    repairCount: completedCorrective.length,
  });

  const totalDebitMinor = journalLineRows.reduce(
    (s, l) => s + l.debitMinor,
    0
  );
  const totalCreditMinor = journalLineRows.reduce(
    (s, l) => s + l.creditMinor,
    0
  );
  const lowStockParts = partRows.filter(
    (p) => Number(p.stockQuantity) <= Number(p.minStockQuantity)
  );

  const effectiveOilUnits = options?.simulateStaleBalance
    ? oilUnitRows.map((u) => ({
        ...u,
        availableCapacityBpd: computeDeterministicStaleBpd(
          u.availableCapacityBpd
        ),
      }))
    : oilUnitRows;

  const effectiveCounterparties = options?.simulateStaleBalance
    ? cpRows.map((c) => ({
        ...c,
        creditExposureMinor: computeDeterministicStaleExposureMinor(
          c.creditExposureMinor
        ),
      }))
    : cpRows;

  const effectiveBudgets = options?.simulateStaleBalance
    ? budgetRows.map((b) => ({
        ...b,
        committedMinor: 0,
        actualMinor: 0,
      }))
    : budgetRows;

  const digest = createHash("sha256")
    .update(
      `${wsId}:${resetEpoch}:${periodEnd.toISOString()}:${auditRows.length}`
    )
    .digest("hex")
    .slice(0, 12);

  return {
    reportRef: `BI-${resetEpoch}-${digest}`,
    simulatedAt: periodEnd.toISOString(),
    exploratoryModeEnabled:
      wsRow?.exploratoryModeEnabled ?? ctx.workspace.exploratoryModeEnabled,
    exploratorySeed: wsRow?.exploratorySeed ?? ctx.workspace.exploratorySeed,
    assets: {
      totalAssets: assetRows.length,
      degradedOrOutCount: assetRows.filter(
        (a) => a.operationalStatus !== "OPERATIONAL"
      ).length,
      overlapSafeDowntimeHours30d: Number(downtimeHours.toFixed(4)),
      mtbf: reliability.mtbf,
      mttr: reliability.mttr,
    },
    domains: {
      oilNominalBpd: effectiveOilUnits.reduce(
        (s, u) => s + Number(u.nominalCapacityBpd),
        0
      ),
      oilAvailableBpd: effectiveOilUnits.reduce(
        (s, u) => s + Number(u.availableCapacityBpd),
        0
      ),
      oilRealizedBpd: effectiveOilUnits.reduce(
        (s, u) => s + Number(u.realizedProductionBpd),
        0
      ),
      oilTankPhysicalBbl: oilTankRows.reduce(
        (s, t) => s + Number(t.physicalVolumeBbl),
        0
      ),
      gasPhysicalSm3: gasStreamRows.reduce(
        (s, g) => s + Number(g.physicalVolumeSm3),
        0
      ),
      powerAvailableMw: powerUnitRows.reduce(
        (s, p) => s + Number(p.availableCapacityMw),
        0
      ),
      powerActiveReservedMw: powerResRows.reduce(
        (s, r) => s + Number(r.reservedMw),
        0
      ),
    },
    tradingAndFinance: {
      tradesCount: tradeRows.length,
      confirmedNotionalMinor: tradeRows
        .filter((t) =>
          ["CONFIRMED", "ALLOCATED", "DELIVERED"].includes(t.status)
        )
        .reduce((s, t) => s + t.notionalMinor, 0),
      counterpartyExposureMinor: effectiveCounterparties.reduce(
        (s, c) => s + c.creditExposureMinor,
        0
      ),
      arInvoicedUsdMinor: invoiceRows
        .filter((i) => i.direction === "AR" && i.status !== "DRAFT")
        .reduce((s, i) => s + i.reportingAmountMinor, 0),
      apInvoicedUsdMinor: invoiceRows
        .filter((i) => i.direction === "AP" && i.status !== "DRAFT")
        .reduce((s, i) => s + i.reportingAmountMinor, 0),
      ledgerDebitMinor: totalDebitMinor,
      ledgerCreditMinor: totalCreditMinor,
      ledgerBalanced: totalDebitMinor === totalCreditMinor,
      budgetAllocatedMinor: effectiveBudgets.reduce(
        (s, b) => s + b.allocatedMinor,
        0
      ),
      budgetCommittedMinor: effectiveBudgets.reduce(
        (s, b) => s + b.committedMinor,
        0
      ),
      budgetActualMinor: effectiveBudgets.reduce(
        (s, b) => s + b.actualMinor,
        0
      ),
    },
    supplyChain: {
      sparePartsCount: partRows.length,
      lowStockPartsCount: lowStockParts.length,
      openPoCount: poRows.filter(
        (p) => p.status === "OPEN" || p.status === "PARTIALLY_RECEIVED"
      ).length,
    },
    governanceAndQa: {
      openRisksCount: riskRows.filter((r) => r.status !== "CLOSED").length,
      hseIncidentsCount: hseRows.length,
      documentsCount: docRows.length,
      qaExecutionsCount: qaExecRows.length,
      auditTotalCount: auditRows.length,
      auditRejectedCount: auditRows.filter((a) => a.outcome === "REJECTED")
        .length,
      auditQaFaultCount: auditRows.filter((a) => a.qaInjectedFault).length,
    },
  };
}