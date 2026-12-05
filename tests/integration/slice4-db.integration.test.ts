import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getTestDb, getTestPgPool } from "@/db";
import {
  budgets,
  contracts,
  counterparties,
  journalLines,
  sessions,
  workspaces,
} from "@/db/schema";
import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import {
  allocateScheduleFromTrade,
  createTrade,
  deliverSchedule,
  reviewTrade,
} from "@/application/workflows/slice3-workflows";
import {
  approveAndIssueInvoice,
  createAndFinalizeSettlement,
  createInvoiceFromSettlement,
  postPayment,
} from "@/application/workflows/slice4-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { executeCommand } from "@/platform/pipeline/command-pipeline";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Vertical Slice 4 — Settlement, FX Invoices, SoD/Limits, Budgets, Payments & Balanced Ledger Gate", () => {
  const createdWorkspaceIds: string[] = [];
  let prevQaTokenEnv: string | undefined;

  beforeAll(() => {
    prevQaTokenEnv = process.env.QA_AUTOMATION_TOKEN_ENABLED;
    process.env.QA_AUTOMATION_TOKEN_ENABLED = "true";
  });

  afterAll(async () => {
    const db = getTestDb();
    for (const wsId of createdWorkspaceIds) {
      await db.delete(workspaces).where(eq(workspaces.id, wsId));
    }
    if (prevQaTokenEnv === undefined) {
      delete process.env.QA_AUTOMATION_TOKEN_ENABLED;
    } else {
      process.env.QA_AUTOMATION_TOKEN_ENABLED = prevQaTokenEnv;
    }
    await getTestPgPool().end();
  });

  function qaRequest(url: string, token: string): Request {
    return new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hesperia-QA-Token": token,
      },
    });
  }

  it("enforces Settlement -> EUR/USD FX AR Invoice -> Balanced Ledger -> Partial/Final Payments & Exposure Release", async () => {
    const db = getTestDb();
    const boot = await bootstrapVisitorWorkspaceSession(db, {
      isQaAutomation: true,
    });
    createdWorkspaceIds.push(boot.workspaceId);

    const ctxOps = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );
    const snap = await readWorkspaceSnapshot(db, ctxOps);

    const oilContract = snap.contracts.find(
      (c) => c.contractNumber === "CTR-OIL-SELL-01"
    );
    const tank = snap.oilTanks[0];
    const ccOps = snap.costCenters.find((c) => c.code === "CC-OPS-01");
    const adminActor = snap.actors.find((a) => a.employeeCode === "ACT-ADM-01");

    if (!oilContract || !tank || !ccOps || !adminActor) {
      throw new Error("Expected Slice 4 baseline entities.");
    }

    const wStart = new Date(
      boot.simulatedNow.getTime() + 24 * 3_600_000
    ).toISOString();
    const wEnd = new Date(
      boot.simulatedNow.getTime() + 30 * 3_600_000
    ).toISOString();
    const dueAt = new Date(
      boot.simulatedNow.getTime() + 30 * 24 * 3_600_000
    ).toISOString();

    const trade = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxOps,
        input: {
          contractId: oilContract.id,
          quantity: "500.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );
    expect(trade.notionalMinor).toBe(3_825_000);

    await db
      .update(sessions)
      .set({ activeActorId: adminActor.id })
      .where(eq(sessions.id, boot.sessionId));
    const ctxAdmin = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    await db.transaction((tx) =>
      reviewTrade({
        tx,
        ctx: ctxAdmin,
        tradeId: trade.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );

    const alloc = await db.transaction((tx) =>
      allocateScheduleFromTrade({
        tx,
        ctx: ctxOps,
        input: {
          tradeId: trade.id,
          sourceEntityType: "OIL_TANK",
          sourceEntityId: tank.id,
          scheduledQuantity: "500.0000",
          expectedTradeVersion: 2,
        },
      })
    );

    // 1. Settlement blocked while schedule is still SCHEDULED -> 409 STATE_CONFLICT
    await expect(
      db.transaction((tx) =>
        createAndFinalizeSettlement({
          tx,
          ctx: ctxOps,
          input: { scheduleId: alloc.schedule.id, adjustmentMinor: 0 },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

    // Deliver 450 bbl (PARTIAL_DEVIATION)
    const delivered = await db.transaction((tx) =>
      deliverSchedule({
        tx,
        ctx: ctxAdmin,
        scheduleId: alloc.schedule.id,
        input: {
          deliveredQuantity: "450.0000",
          expectedVersion: alloc.schedule.version,
        },
      })
    );

    // 2. Finalize settlement with -5000 minor (-USD 50.00) deviation adjustment
    const settlement = await db.transaction((tx) =>
      createAndFinalizeSettlement({
        tx,
        ctx: ctxOps,
        input: {
          scheduleId: delivered.schedule.id,
          adjustmentMinor: -5000,
        },
      })
    );
    expect(settlement.grossAmountMinor).toBe(3_442_500);
    expect(settlement.netAmountMinor).toBe(3_437_500);
    expect(settlement.status).toBe("FINALIZED");

    // Duplicate settlement on same schedule rejected -> 409
    await expect(
      db.transaction((tx) =>
        createAndFinalizeSettlement({
          tx,
          ctx: ctxOps,
          input: { scheduleId: delivered.schedule.id },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

    // 3. Create AR Invoice in EUR (FX rate 1.0845 EUR/USD preserved)
    const inv = await db.transaction((tx) =>
      createInvoiceFromSettlement({
        tx,
        ctx: ctxOps,
        input: {
          settlementId: settlement.id,
          costCenterId: ccOps.id,
          originalCurrency: "EUR",
          dueAt,
        },
      })
    );
    expect(inv.direction).toBe("AR");
    expect(inv.originalCurrency).toBe("EUR");
    expect(inv.reportingCurrency).toBe("USD");
    expect(inv.fxRateApplied).toBe("1.08450000");
    expect(inv.status).toBe("DRAFT");

    // 4. OPS actor blocked by RBAC on /api/v1/finance/invoices/[id]/issue -> 403
    const opsActor = snap.actors.find((a) => a.employeeCode === "ACT-OPS-01");
    if (!opsActor) throw new Error("Expected ACT-OPS-01.");
    await db
      .update(sessions)
      .set({ activeActorId: opsActor.id })
      .where(eq(sessions.id, boot.sessionId));

    const deniedIssueRes = await executeCommand({
      db,
      request: qaRequest(
        `http://localhost/api/v1/finance/invoices/${inv.id}/issue`,
        boot.rawToken
      ),
      route: `/api/v1/finance/invoices/${inv.id}/issue`,
      action: "FINANCE_INVOICE_ISSUE",
      entityType: "invoice",
      requiredPermission: "invoice:approve",
      inputSchema: z.object({ expectedVersion: z.number().int().min(1) }),
      rawInput: { expectedVersion: 1 },
      handler: async () => ({
        data: {},
        audit: {
          action: "FINANCE_INVOICE_ISSUE",
          entityType: "invoice",
          entityId: inv.id,
          beforeState: null,
          afterState: null,
        },
      }),
    });
    expect(deniedIssueRes.status).toBe(403);

    // 5. Version conflict -> 409; valid issue by ACT-ADM-01 -> ISSUED + balanced double-entry
    await expect(
      db.transaction((tx) =>
        approveAndIssueInvoice({
          tx,
          ctx: ctxAdmin,
          invoiceId: inv.id,
          input: { expectedVersion: 99 },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "VERSION_CONFLICT" });

    const issued = await db.transaction((tx) =>
      approveAndIssueInvoice({
        tx,
        ctx: ctxAdmin,
        invoiceId: inv.id,
        input: { expectedVersion: 1 },
      })
    );
    expect(issued.invoice.status).toBe("ISSUED");
    expect(issued.journal.lines.length).toBe(2);

    const issueDebits = issued.journal.lines.reduce(
      (s, l) => s + l.debitMinor,
      0
    );
    const issueCredits = issued.journal.lines.reduce(
      (s, l) => s + l.creditMinor,
      0
    );
    expect(issueDebits).toBe(issued.invoice.reportingAmountMinor);
    expect(issueCredits).toBe(issued.invoice.reportingAmountMinor);

    // 6. Partial payment (EUR 10,000.00 = 1,000,000 minor) -> PARTIALLY_PAID + reduces credit exposure
    const pay1 = await db.transaction((tx) =>
      postPayment({
        tx,
        ctx: ctxAdmin,
        input: {
          invoiceId: inv.id,
          amountMinor: 1_000_000,
          sourceRef: "WIRE-EUR-001",
          expectedInvoiceVersion: issued.invoice.version,
        },
      })
    );
    expect(pay1.payment.direction).toBe("INBOUND");
    expect(pay1.payment.reportingAmountMinor).toBe(1_084_500);
    expect(pay1.invoice.status).toBe("PARTIALLY_PAID");

    const [cpAfterPay1] = await db
      .select()
      .from(counterparties)
      .where(
        and(
          eq(counterparties.workspaceId, boot.workspaceId),
          eq(counterparties.code, "CP-IBERIA-01")
        )
      );
    expect(cpAfterPay1?.creditExposureMinor).toBe(3_825_000 - 1_084_500);

    // Overpayment rejected -> 422
    const remainingOrig =
      pay1.invoice.originalAmountMinor - pay1.invoice.paidAmountMinor;
    await expect(
      db.transaction((tx) =>
        postPayment({
          tx,
          ctx: ctxAdmin,
          input: {
            invoiceId: inv.id,
            amountMinor: remainingOrig + 1,
            sourceRef: "WIRE-EUR-OVER",
            expectedInvoiceVersion: pay1.invoice.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    // Final payment -> PAID
    const pay2 = await db.transaction((tx) =>
      postPayment({
        tx,
        ctx: ctxAdmin,
        input: {
          invoiceId: inv.id,
          amountMinor: remainingOrig,
          sourceRef: "WIRE-EUR-002",
          expectedInvoiceVersion: pay1.invoice.version,
        },
      })
    );
    expect(pay2.invoice.status).toBe("PAID");
    expect(pay2.invoice.paidAmountMinor).toBe(
      pay2.invoice.originalAmountMinor
    );

    // Verify full workspace double-entry balance
    const allLines = await db
      .select()
      .from(journalLines)
      .where(eq(journalLines.workspaceId, boot.workspaceId));
    const totalDebit = allLines.reduce((s, l) => s + l.debitMinor, 0);
    const totalCredit = allLines.reduce((s, l) => s + l.creditMinor, 0);
    expect(totalDebit).toBeGreaterThan(0);
    expect(totalDebit).toBe(totalCredit);
  }, 30_000);

  it("enforces AP invoice SoD, approval limits, budget actuals and budget ceiling 422", async () => {
    const db = getTestDb();
    const boot = await bootstrapVisitorWorkspaceSession(db, {
      isQaAutomation: true,
    });
    createdWorkspaceIds.push(boot.workspaceId);

    const ctxOps = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );
    const snap = await readWorkspaceSnapshot(db, ctxOps);

    const cpIberia = snap.counterparties.find(
      (c) => c.code === "CP-IBERIA-01"
    );
    const tank = snap.oilTanks[0];
    const ccMaint = snap.costCenters.find((c) => c.code === "CC-MNT-01");
    const adminActor = snap.actors.find((a) => a.employeeCode === "ACT-ADM-01");

    if (!cpIberia || !tank || !ccMaint || !adminActor) {
      throw new Error("Expected baseline AP test entities.");
    }

    const [buyContract] = await db
      .insert(contracts)
      .values({
        workspaceId: boot.workspaceId,
        counterpartyId: cpIberia.id,
        contractNumber: "CTR-OIL-BUY-FIN",
        commodity: "OIL",
        side: "BUY",
        pricingModel: "FIXED",
        fixedPriceMinor: 10_000, // USD 100.00 / bbl
        marketIndexId: null,
        spreadMinor: 0,
        currency: "USD",
        contractedQuantity: "5000.0000",
        quantityUnit: "bbl",
        referenceCondition: "15C",
        status: "ACTIVE",
        validFrom: new Date(boot.simulatedNow.getTime() - 7 * 24 * 3_600_000),
        validTo: new Date(boot.simulatedNow.getTime() + 90 * 24 * 3_600_000),
      })
      .returning();

    if (!buyContract) {
      throw new Error("Failed to insert BUY contract.");
    }

    await db
      .update(sessions)
      .set({ activeActorId: adminActor.id })
      .where(eq(sessions.id, boot.sessionId));
    const ctxAdmin = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    const wStart = new Date(
      boot.simulatedNow.getTime() + 24 * 3_600_000
    ).toISOString();
    const wEnd = new Date(
      boot.simulatedNow.getTime() + 30 * 3_600_000
    ).toISOString();
    const dueAt = new Date(
      boot.simulatedNow.getTime() + 30 * 24 * 3_600_000
    ).toISOString();

    const helperDeliverAndSettle = async (
      qty: string,
      adjustmentMinor = 0
    ) => {
      const trd = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: buyContract.id,
            quantity: qty,
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: trd.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      const sch = await db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: trd.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: tank.id,
            scheduledQuantity: qty,
            expectedTradeVersion: 2,
          },
        })
      );
      const del = await db.transaction((tx) =>
        deliverSchedule({
          tx,
          ctx: ctxAdmin,
          scheduleId: sch.schedule.id,
          input: {
            deliveredQuantity: qty,
            expectedVersion: sch.schedule.version,
          },
        })
      );
      return db.transaction((tx) =>
        createAndFinalizeSettlement({
          tx,
          ctx: ctxOps,
          input: {
            scheduleId: del.schedule.id,
            adjustmentMinor,
          },
        })
      );
    };

    // 1. SoD Violation: Admin creates invoice and tries to issue it themselves -> 403 SOD_VIOLATION
    const sett1 = await helperDeliverAndSettle("100.0000"); // USD 10,000.00
    const adminSelfInv = await db.transaction((tx) =>
      createInvoiceFromSettlement({
        tx,
        ctx: ctxAdmin,
        input: {
          settlementId: sett1.id,
          costCenterId: ccMaint.id,
          originalCurrency: "USD",
          dueAt,
        },
      })
    );
    await expect(
      db.transaction((tx) =>
        approveAndIssueInvoice({
          tx,
          ctx: ctxAdmin,
          invoiceId: adminSelfInv.id,
          input: { expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "SOD_VIOLATION" });

    // 2. Approval Limit Exceeded: USD 90k + USD 20k adjustment = USD 110k > USD 100k role limit -> 403
    const settOverLimit = await helperDeliverAndSettle("900.0000", 2_000_000);
    const invOverLimit = await db.transaction((tx) =>
      createInvoiceFromSettlement({
        tx,
        ctx: ctxOps,
        input: {
          settlementId: settOverLimit.id,
          costCenterId: ccMaint.id,
          originalCurrency: "USD",
          dueAt,
        },
      })
    );
    await expect(
      db.transaction((tx) =>
        approveAndIssueInvoice({
          tx,
          ctx: ctxAdmin,
          invoiceId: invOverLimit.id,
          input: { expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "APPROVAL_LIMIT_EXCEEDED" });

    // 3. Budget Actual Update & Ceiling 422 on CC-MNT-01 (allocated 15,000,000 minor = USD 150,000)
    const sett90k = await helperDeliverAndSettle("900.0000", 0);
    const inv90k = await db.transaction((tx) =>
      createInvoiceFromSettlement({
        tx,
        ctx: ctxOps,
        input: {
          settlementId: sett90k.id,
          costCenterId: ccMaint.id,
          originalCurrency: "USD",
          dueAt,
        },
      })
    );
    const issued90k = await db.transaction((tx) =>
      approveAndIssueInvoice({
        tx,
        ctx: ctxAdmin,
        invoiceId: inv90k.id,
        input: { expectedVersion: 1 },
      })
    );
    expect(issued90k.invoice.direction).toBe("AP");

    const [budgetAfter90k] = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id)
        )
      );
    expect(budgetAfter90k?.actualMinor).toBe(9_000_000);

    // Outbound payment settles AP invoice and keeps ledger balanced
    const outPay = await db.transaction((tx) =>
      postPayment({
        tx,
        ctx: ctxAdmin,
        input: {
          invoiceId: issued90k.invoice.id,
          amountMinor: 9_000_000,
          sourceRef: "ACH-AP-001",
          expectedInvoiceVersion: issued90k.invoice.version,
        },
      })
    );
    expect(outPay.payment.direction).toBe("OUTBOUND");
    expect(outPay.invoice.status).toBe("PAID");

    // Second AP invoice of USD 70,000 (90k + 70k = 160k > 150k allocated) -> 422
    const sett70k = await helperDeliverAndSettle("700.0000", 0);
    const inv70k = await db.transaction((tx) =>
      createInvoiceFromSettlement({
        tx,
        ctx: ctxOps,
        input: {
          settlementId: sett70k.id,
          costCenterId: ccMaint.id,
          originalCurrency: "USD",
          dueAt,
        },
      })
    );
    await expect(
      db.transaction((tx) =>
        approveAndIssueInvoice({
          tx,
          ctx: ctxAdmin,
          invoiceId: inv70k.id,
          input: { expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
  }, 30_000);
});