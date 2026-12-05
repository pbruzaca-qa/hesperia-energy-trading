import { randomBytes } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import type { HesperiaTransaction } from "@/db";
import {
  budgets,
  chartOfAccounts,
  costCenters,
  counterparties,
  fxRates,
  invoices,
  journalEntries,
  journalLines,
  payments,
  schedules,
  settlements,
  trades,
} from "@/db/schema";
import type { AuthenticatedContext } from "@/platform/auth/session";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  assertBalancedJournalLines,
  assertCurrencyCode,
  computeSettlementAmountsMinor,
  convertCurrencyMinor,
  parseScaledDecimal,
} from "@/platform/precision-kernel";

export async function createAndFinalizeSettlement(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    scheduleId: string;
    adjustmentMinor?: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [sched] = await tx
    .select()
    .from(schedules)
    .where(and(eq(schedules.workspaceId, wsId), eq(schedules.id, input.scheduleId)))
    .for("update")
    .limit(1);

  if (!sched) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Schedule was not found in the active workspace.",
    });
  }

  if (sched.status !== "DELIVERED" && sched.status !== "PARTIAL_DEVIATION") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Schedule must be DELIVERED or PARTIAL_DEVIATION before settlement. Current status: "${sched.status}".`,
    });
  }

  const [existing] = await tx
    .select()
    .from(settlements)
    .where(
      and(
        eq(settlements.workspaceId, wsId),
        eq(settlements.scheduleId, sched.id),
        ne(settlements.status, "CANCELLED")
      )
    )
    .limit(1);

  if (existing) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Schedule ${sched.scheduleNumber} already has finalized settlement ${existing.settlementNumber}.`,
    });
  }

  const [trade] = await tx
    .select()
    .from(trades)
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, sched.tradeId)))
    .limit(1);

  if (!trade) {
    throw new Error("Parent trade missing during settlement.");
  }

  const deliveredScaled = parseScaledDecimal(
    sched.deliveredQuantity,
    4,
    "Delivered quantity"
  );
  if (deliveredScaled <= 0n) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Cannot settle a schedule with zero delivered quantity.",
    });
  }

  let amounts: ReturnType<typeof computeSettlementAmountsMinor>;
  try {
    amounts = computeSettlementAmountsMinor({
      settledQuantity: sched.deliveredQuantity,
      unitPriceMinor: trade.unitPriceMinor,
      adjustmentMinor: input.adjustmentMinor ?? 0,
    });
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message:
        err instanceof Error ? err.message : "Invalid settlement calculation.",
    });
  }

  const settlementNumber = `SET-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(settlements)
    .values({
      workspaceId: wsId,
      settlementNumber,
      tradeId: trade.id,
      scheduleId: sched.id,
      counterpartyId: trade.counterpartyId,
      settledQuantity: sched.deliveredQuantity,
      unitPriceMinor: trade.unitPriceMinor,
      grossAmountMinor: amounts.grossAmountMinor,
      adjustmentMinor: amounts.adjustmentMinor,
      netAmountMinor: amounts.netAmountMinor,
      currency: trade.currency,
      status: "FINALIZED",
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create settlement.");
  }

  return created;
}

export async function createInvoiceFromSettlement(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    settlementId: string;
    costCenterId: string;
    originalCurrency?: string;
    originalAmountMinor?: number;
    dueAt: string;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [sett] = await tx
    .select()
    .from(settlements)
    .where(
      and(eq(settlements.workspaceId, wsId), eq(settlements.id, input.settlementId))
    )
    .for("update")
    .limit(1);

  if (!sett) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Settlement was not found in the active workspace.",
    });
  }

  if (sett.status !== "FINALIZED") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Settlement must be FINALIZED before invoicing. Current status: "${sett.status}".`,
    });
  }

  const [existingInv] = await tx
    .select()
    .from(invoices)
    .where(
      and(
        eq(invoices.workspaceId, wsId),
        eq(invoices.settlementId, sett.id),
        ne(invoices.status, "CANCELLED")
      )
    )
    .limit(1);

  if (existingInv) {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Settlement ${sett.settlementNumber} already has invoice ${existingInv.invoiceNumber}.`,
    });
  }

  const [cc] = await tx
    .select()
    .from(costCenters)
    .where(
      and(
        eq(costCenters.workspaceId, wsId),
        eq(costCenters.id, input.costCenterId)
      )
    )
    .limit(1);

  if (!cc) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Cost center was not found in the active workspace.",
    });
  }

  const [trade] = await tx
    .select()
    .from(trades)
    .where(and(eq(trades.workspaceId, wsId), eq(trades.id, sett.tradeId)))
    .limit(1);

  if (!trade) {
    throw new Error("Parent trade missing during invoice creation.");
  }

  const dueDate = new Date(input.dueAt);
  if (dueDate.getTime() < ctx.workspace.simulatedNow.getTime()) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: "Invoice due date cannot precede current simulated clock.",
    });
  }

  let origCurrency: ReturnType<typeof assertCurrencyCode>;
  try {
    origCurrency = assertCurrencyCode(
      (input.originalCurrency ?? sett.currency).toUpperCase()
    );
  } catch (err) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: err instanceof Error ? err.message : "Unsupported currency.",
    });
  }

  let fxRateApplied = "1.00000000";
  let origAmountMinor = sett.netAmountMinor;
  let reportingAmountMinor = sett.netAmountMinor;

  if (origCurrency !== "USD") {
    const [fxRow] = await tx
      .select()
      .from(fxRates)
      .where(
        and(
          eq(fxRates.workspaceId, wsId),
          eq(fxRates.baseCurrency, origCurrency),
          eq(fxRates.quoteCurrency, "USD")
        )
      )
      .limit(1);

    if (!fxRow) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message: `Missing FX rate for ${origCurrency}/USD.`,
      });
    }

    fxRateApplied = fxRow.rate;

    if (input.originalAmountMinor !== undefined) {
      origAmountMinor = input.originalAmountMinor;
    } else {
      origAmountMinor = Math.max(
        1,
        Math.round(sett.netAmountMinor / Number(fxRow.rate))
      );
    }

    try {
      const fxConv = convertCurrencyMinor({
        amountMinor: origAmountMinor,
        sourceCurrency: origCurrency,
        targetCurrency: "USD",
        fxRate: fxRow.rate,
        roundingMode: "HALF_UP",
      });
      reportingAmountMinor = fxConv.convertedAmountMinor;
    } catch (err) {
      throw new HesperiaAppError({
        status: 422,
        code: "VALIDATION_ERROR",
        message:
          err instanceof Error ? err.message : "FX conversion failed.",
      });
    }
  } else if (
    input.originalAmountMinor !== undefined &&
    input.originalAmountMinor !== sett.netAmountMinor
  ) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `USD invoice amount (${input.originalAmountMinor}) must match settlement net amount (${sett.netAmountMinor}).`,
    });
  }

  const direction = trade.side === "SELL" ? ("AR" as const) : ("AP" as const);
  const invoiceNumber = `INV-${direction}-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [created] = await tx
    .insert(invoices)
    .values({
      workspaceId: wsId,
      invoiceNumber,
      settlementId: sett.id,
      counterpartyId: sett.counterpartyId,
      costCenterId: cc.id,
      direction,
      originalCurrency: origCurrency,
      originalAmountMinor: origAmountMinor,
      reportingCurrency: "USD",
      fxRateApplied,
      reportingAmountMinor,
      paidAmountMinor: 0,
      dueAt: dueDate,
      status: "DRAFT",
      requesterActorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!created) {
    throw new Error("Failed to create invoice.");
  }

  return created;
}

async function postBalancedJournalEntry(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  sourceEntityType: string;
  sourceEntityId: string;
  description: string;
  originalCurrency: string;
  originalAmountMinor: number;
  fxRateApplied: string;
  lines: Array<{
    accountId: string;
    costCenterId: string;
    debitMinor: number;
    creditMinor: number;
  }>;
}) {
  const { tx, ctx } = params;
  const wsId = ctx.workspace.id;

  assertBalancedJournalLines(params.lines);

  const entryNumber = `JE-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [entry] = await tx
    .insert(journalEntries)
    .values({
      workspaceId: wsId,
      entryNumber,
      sourceEntityType: params.sourceEntityType,
      sourceEntityId: params.sourceEntityId,
      description: params.description,
      reportingCurrency: "USD",
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!entry) {
    throw new Error("Failed to create journal entry.");
  }

  const insertedLines = await tx
    .insert(journalLines)
    .values(
      params.lines.map((l) => ({
        workspaceId: wsId,
        journalEntryId: entry.id,
        accountId: l.accountId,
        costCenterId: l.costCenterId,
        debitMinor: l.debitMinor,
        creditMinor: l.creditMinor,
        originalCurrency: params.originalCurrency,
        originalAmountMinor: params.originalAmountMinor,
        fxRateApplied: params.fxRateApplied,
      }))
    )
    .returning();

  return { entry, lines: insertedLines };
}

export async function approveAndIssueInvoice(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  invoiceId: string;
  input: {
    expectedVersion: number;
  };
}) {
  const { tx, ctx, invoiceId, input } = params;
  const wsId = ctx.workspace.id;

  const [inv] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.workspaceId, wsId), eq(invoices.id, invoiceId)))
    .for("update")
    .limit(1);

  if (!inv) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Invoice was not found in the active workspace.",
    });
  }

  if (inv.version !== input.expectedVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Invoice version conflict. Expected ${input.expectedVersion}, actual ${inv.version}.`,
    });
  }

  if (inv.status !== "DRAFT") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Invoice in status "${inv.status}" cannot be issued.`,
    });
  }

  if (inv.requesterActorId === ctx.actor.id) {
    throw new HesperiaAppError({
      status: 403,
      code: "SOD_VIOLATION",
      message:
        "Separation of Duties violation: the invoice requester cannot approve and issue their own invoice.",
    });
  }

  if (inv.reportingAmountMinor > ctx.role.approvalLimitMinor) {
    throw new HesperiaAppError({
      status: 403,
      code: "APPROVAL_LIMIT_EXCEEDED",
      message: `Invoice reporting amount (${inv.reportingAmountMinor} minor USD) exceeds role ${ctx.role.code} approval limit (${ctx.role.approvalLimitMinor} minor USD).`,
    });
  }

  const coaRows = await tx
    .select()
    .from(chartOfAccounts)
    .where(eq(chartOfAccounts.workspaceId, wsId));

  const accByCode = new Map(coaRows.map((a) => [a.code, a]));
  const accAr = accByCode.get("1100");
  const accAp = accByCode.get("2100");
  const accRev = accByCode.get("4000");
  const accExp = accByCode.get("5000");

  if (!accAr || !accAp || !accRev || !accExp) {
    throw new Error("Required Chart of Accounts entries missing.");
  }

  const amtUsd = inv.reportingAmountMinor;

  if (inv.direction === "AP") {
    const fiscalYear = ctx.workspace.simulatedNow.getUTCFullYear();
    const [budgetRow] = await tx
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, wsId),
          eq(budgets.costCenterId, inv.costCenterId),
          eq(budgets.accountId, accExp.id),
          eq(budgets.fiscalYear, fiscalYear)
        )
      )
      .for("update")
      .limit(1);

    if (budgetRow) {
      if (budgetRow.actualMinor + amtUsd > budgetRow.allocatedMinor) {
        throw new HesperiaAppError({
          status: 422,
          code: "VALIDATION_ERROR",
          message: `AP invoice (${amtUsd} minor USD) exceeds remaining budget allocation (${budgetRow.allocatedMinor - budgetRow.actualMinor} minor USD).`,
        });
      }
      await tx
        .update(budgets)
        .set({
          actualMinor: budgetRow.actualMinor + amtUsd,
          version: budgetRow.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(budgets.id, budgetRow.id));
    }
  }

  const journal = await postBalancedJournalEntry({
    tx,
    ctx,
    sourceEntityType: "invoice",
    sourceEntityId: inv.id,
    description: `Issue ${inv.direction} invoice ${inv.invoiceNumber} (${inv.originalCurrency} ${inv.originalAmountMinor} @ FX ${inv.fxRateApplied})`,
    originalCurrency: inv.originalCurrency,
    originalAmountMinor: inv.originalAmountMinor,
    fxRateApplied: inv.fxRateApplied,
    lines:
      inv.direction === "AR"
        ? [
            {
              accountId: accAr.id,
              costCenterId: inv.costCenterId,
              debitMinor: amtUsd,
              creditMinor: 0,
            },
            {
              accountId: accRev.id,
              costCenterId: inv.costCenterId,
              debitMinor: 0,
              creditMinor: amtUsd,
            },
          ]
        : [
            {
              accountId: accExp.id,
              costCenterId: inv.costCenterId,
              debitMinor: amtUsd,
              creditMinor: 0,
            },
            {
              accountId: accAp.id,
              costCenterId: inv.costCenterId,
              debitMinor: 0,
              creditMinor: amtUsd,
            },
          ],
  });

  const [updatedInv] = await tx
    .update(invoices)
    .set({
      status: "ISSUED",
      approverActorId: ctx.actor.id,
      version: inv.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(invoices.workspaceId, wsId), eq(invoices.id, inv.id)))
    .returning();

  if (!updatedInv) {
    throw new Error("Failed to issue invoice.");
  }

  return { before: inv, invoice: updatedInv, journal };
}

export async function postPayment(params: {
  tx: HesperiaTransaction;
  ctx: AuthenticatedContext;
  input: {
    invoiceId: string;
    amountMinor: number;
    sourceRef: string;
    expectedInvoiceVersion: number;
  };
}) {
  const { tx, ctx, input } = params;
  const wsId = ctx.workspace.id;

  const [inv] = await tx
    .select()
    .from(invoices)
    .where(and(eq(invoices.workspaceId, wsId), eq(invoices.id, input.invoiceId)))
    .for("update")
    .limit(1);

  if (!inv) {
    throw new HesperiaAppError({
      status: 404,
      code: "NOT_FOUND",
      message: "Invoice was not found in the active workspace.",
    });
  }

  if (inv.version !== input.expectedInvoiceVersion) {
    throw new HesperiaAppError({
      status: 409,
      code: "VERSION_CONFLICT",
      message: `Invoice version conflict. Expected ${input.expectedInvoiceVersion}, actual ${inv.version}.`,
    });
  }

  if (inv.status !== "ISSUED" && inv.status !== "PARTIALLY_PAID") {
    throw new HesperiaAppError({
      status: 409,
      code: "STATE_CONFLICT",
      message: `Cannot post payment on invoice in status "${inv.status}".`,
    });
  }

  const remainingOrig = inv.originalAmountMinor - inv.paidAmountMinor;
  if (input.amountMinor <= 0 || input.amountMinor > remainingOrig) {
    throw new HesperiaAppError({
      status: 422,
      code: "VALIDATION_ERROR",
      message: `Payment amount (${input.amountMinor}) must be > 0 and <= open balance (${remainingOrig} minor ${inv.originalCurrency}).`,
    });
  }

  const invCurrency = assertCurrencyCode(inv.originalCurrency);
  const reportingAmountMinor =
    invCurrency === "USD"
      ? input.amountMinor
      : convertCurrencyMinor({
          amountMinor: input.amountMinor,
          sourceCurrency: invCurrency,
          targetCurrency: "USD",
          fxRate: inv.fxRateApplied,
          roundingMode: "HALF_UP",
        }).convertedAmountMinor;

  const payDirection =
    inv.direction === "AR" ? ("INBOUND" as const) : ("OUTBOUND" as const);
  const paymentNumber = `PAY-${ctx.workspace.resetEpoch}-${Date.now().toString(36).toUpperCase()}-${randomBytes(2).toString("hex").toUpperCase()}`;

  const [payment] = await tx
    .insert(payments)
    .values({
      workspaceId: wsId,
      paymentNumber,
      invoiceId: inv.id,
      counterpartyId: inv.counterpartyId,
      direction: payDirection,
      currency: inv.originalCurrency,
      amountMinor: input.amountMinor,
      fxRateApplied: inv.fxRateApplied,
      reportingAmountMinor,
      status: "POSTED",
      sourceRef: input.sourceRef.trim(),
      actorId: ctx.actor.id,
      simulatedAt: ctx.workspace.simulatedNow,
    })
    .returning();

  if (!payment) {
    throw new Error("Failed to insert payment.");
  }

  const nextPaid = inv.paidAmountMinor + input.amountMinor;
  const nextStatus =
    nextPaid === inv.originalAmountMinor
      ? ("PAID" as const)
      : ("PARTIALLY_PAID" as const);

  const [updatedInv] = await tx
    .update(invoices)
    .set({
      paidAmountMinor: nextPaid,
      status: nextStatus,
      version: inv.version + 1,
      updatedAt: new Date(),
    })
    .where(and(eq(invoices.workspaceId, wsId), eq(invoices.id, inv.id)))
    .returning();

  if (inv.direction === "AR") {
    const [cp] = await tx
      .select()
      .from(counterparties)
      .where(
        and(
          eq(counterparties.workspaceId, wsId),
          eq(counterparties.id, inv.counterpartyId)
        )
      )
      .for("update")
      .limit(1);

    if (cp) {
      const nextExp = Math.max(
        0,
        cp.creditExposureMinor - reportingAmountMinor
      );
      await tx
        .update(counterparties)
        .set({
          creditExposureMinor: nextExp,
          version: cp.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(counterparties.id, cp.id));
    }
  }

  const coaRows = await tx
    .select()
    .from(chartOfAccounts)
    .where(eq(chartOfAccounts.workspaceId, wsId));
  const accByCode = new Map(coaRows.map((a) => [a.code, a]));
  const accCash = accByCode.get("1010");
  const accAr = accByCode.get("1100");
  const accAp = accByCode.get("2100");

  if (!accCash || !accAr || !accAp) {
    throw new Error("Required Cash/AR/AP accounts missing.");
  }

  const journal = await postBalancedJournalEntry({
    tx,
    ctx,
    sourceEntityType: "payment",
    sourceEntityId: payment.id,
    description: `Post ${payDirection} payment ${payment.paymentNumber} against ${inv.invoiceNumber}`,
    originalCurrency: inv.originalCurrency,
    originalAmountMinor: input.amountMinor,
    fxRateApplied: inv.fxRateApplied,
    lines:
      payDirection === "INBOUND"
        ? [
            {
              accountId: accCash.id,
              costCenterId: inv.costCenterId,
              debitMinor: reportingAmountMinor,
              creditMinor: 0,
            },
            {
              accountId: accAr.id,
              costCenterId: inv.costCenterId,
              debitMinor: 0,
              creditMinor: reportingAmountMinor,
            },
          ]
        : [
            {
              accountId: accAp.id,
              costCenterId: inv.costCenterId,
              debitMinor: reportingAmountMinor,
              creditMinor: 0,
            },
            {
              accountId: accCash.id,
              costCenterId: inv.costCenterId,
              debitMinor: 0,
              creditMinor: reportingAmountMinor,
            },
          ],
  });

  if (!updatedInv) {
    throw new Error("Failed to update invoice paid status.");
  }

  return { payment, invoice: updatedInv, journal };
}