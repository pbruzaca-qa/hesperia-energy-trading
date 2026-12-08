import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getTestDb, getTestPgPool } from "@/db";
import { budgets, chartOfAccounts, sessions, workspaces } from "@/db/schema";
import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import {
  addDocumentVersion,
  buildWorkspaceBiReport,
  createPurchaseOrder,
  createPurchaseRequisition,
  receivePurchaseOrderGoods,
  recordHseIncident,
  recordQaExecution,
  recordRiskAssessment,
  reviewPurchaseRequisition,
  triggerExploratoryScenario,
} from "@/application/workflows/slice5-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import {
  computeDocumentChecksumSha256,
  generateExploratoryAnomaly,
} from "@/platform/precision-kernel";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Vertical Slice 5 — Supply Chain, Governance, Exploratory Mode, QA Executions & BI Gate", () => {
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

  it("enforces PR SoD/approval limits, PO budget commitment, partial/full receipt & inventory update", async () => {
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

    const ccMaint = snap.costCenters.find((c) => c.code === "CC-MNT-01");
    const sealPart = snap.spareParts.find((p) => p.code === "PART-SEAL-GT01");
    const supplier = snap.suppliers.find((s) => s.code === "SUP-VALVES-01");
    const maintActor = snap.actors.find((a) => a.employeeCode === "ACT-MNT-01");

    if (!ccMaint || !sealPart || !supplier || !maintActor) {
      throw new Error("Expected Slice 5 baseline supply-chain entities.");
    }

    // 1. Create PR as ACT-OPS-01 for 2.0000 units @ USD 8,200.00 = USD 16,400.00
    const pr = await db.transaction((tx) =>
      createPurchaseRequisition({
        tx,
        ctx: ctxOps,
        input: {
          costCenterId: ccMaint.id,
          sparePartId: sealPart.id,
          quantity: "2.0000",
          justification: "Replenish dry-gas seal kit below minimum stock.",
        },
      })
    );
    expect(pr.estimatedAmountMinor).toBe(1_640_000);
    expect(pr.status).toBe("PENDING_APPROVAL");

    // 2. RBAC blocks ACT-OPS-01 from reviewing PR -> 403
    const deniedPrRes = await executeCommand({
      db,
      request: qaRequest(
        `http://localhost/api/v1/supply-chain/requisitions/${pr.id}/review`,
        boot.rawToken
      ),
      route: `/api/v1/supply-chain/requisitions/${pr.id}/review`,
      action: "SUPPLY_CHAIN_PR_REVIEW",
      entityType: "purchase_requisition",
      requiredPermission: "supply_chain:pr_approve",
      inputSchema: z.object({
        decision: z.enum(["APPROVE", "REJECT"]),
        expectedVersion: z.number().int().min(1),
      }),
      rawInput: { decision: "APPROVE", expectedVersion: 1 },
      handler: async () => ({
        data: {},
        audit: {
          action: "SUPPLY_CHAIN_PR_APPROVE",
          entityType: "purchase_requisition",
          entityId: pr.id,
          beforeState: null,
          afterState: null,
        },
      }),
    });
    expect(deniedPrRes.status).toBe(403);

    // Switch to ACT-MNT-01 (approvalLimitMinor = 5,000,000 = USD 50,000)
    await db
      .update(sessions)
      .set({ activeActorId: maintActor.id })
      .where(eq(sessions.id, boot.sessionId));
    const ctxMaint = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    // 3. Approval Limit Exceeded: 10 units = USD 82,000 > USD 50,000 -> 403
    const hugePr = await db.transaction((tx) =>
      createPurchaseRequisition({
        tx,
        ctx: ctxOps,
        input: {
          costCenterId: ccMaint.id,
          sparePartId: sealPart.id,
          quantity: "10.0000",
          justification: "Bulk order exceeding maintenance supervisor limit.",
        },
      })
    );
    await expect(
      db.transaction((tx) =>
        reviewPurchaseRequisition({
          tx,
          ctx: ctxMaint,
          requisitionId: hugePr.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "APPROVAL_LIMIT_EXCEEDED" });

    // 4. SoD Violation: ACT-MNT-01 cannot approve their own PR -> 403 SOD_VIOLATION
    const maintSelfPr = await db.transaction((tx) =>
      createPurchaseRequisition({
        tx,
        ctx: ctxMaint,
        input: {
          costCenterId: ccMaint.id,
          sparePartId: sealPart.id,
          quantity: "1.0000",
          justification: "Self-requested spare part.",
        },
      })
    );
    await expect(
      db.transaction((tx) =>
        reviewPurchaseRequisition({
          tx,
          ctx: ctxMaint,
          requisitionId: maintSelfPr.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "SOD_VIOLATION" });

    // 5. Approve PR & Issue PO -> commits budget
    const approved = await db.transaction((tx) =>
      reviewPurchaseRequisition({
        tx,
        ctx: ctxMaint,
        requisitionId: pr.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );
    expect(approved.after.status).toBe("APPROVED");

    const poOutcome = await db.transaction((tx) =>
      createPurchaseOrder({
        tx,
        ctx: ctxMaint,
        input: {
          purchaseRequisitionId: pr.id,
          supplierId: supplier.id,
          quoteReference: "QT-VALVES-2026-09",
          expectedPrVersion: approved.after.version,
        },
      })
    );
    expect(poOutcome.purchaseOrder.status).toBe("OPEN");
    expect(poOutcome.requisition.status).toBe("CONVERTED_TO_PO");

    const [budgetCommitted] = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id)
        )
      );
    expect(budgetCommitted?.committedMinor).toBe(1_640_000);
    expect(budgetCommitted?.actualMinor).toBe(0);

    // 6. Partial receipt (1.0000) + over-receipt 422 + final receipt (1.0000)
    const recv1 = await db.transaction((tx) =>
      receivePurchaseOrderGoods({
        tx,
        ctx: ctxOps,
        purchaseOrderId: poOutcome.purchaseOrder.id,
        input: {
          receivedQuantity: "1.0000",
          logisticsTrackingRef: "TRK-ATL-001",
          logisticsStatus: "DELIVERED_TO_SITE",
          expectedVersion: 1,
        },
      })
    );
    expect(recv1.purchaseOrder.status).toBe("PARTIALLY_RECEIVED");
    expect(recv1.sparePart.stockQuantity).toBe("2.0000");

    await expect(
      db.transaction((tx) =>
        receivePurchaseOrderGoods({
          tx,
          ctx: ctxOps,
          purchaseOrderId: poOutcome.purchaseOrder.id,
          input: {
            receivedQuantity: "1.5000",
            logisticsTrackingRef: "TRK-ATL-OVER",
            logisticsStatus: "DELIVERED_TO_SITE",
            expectedVersion: 2,
          },
        })
      )
    ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

    const recv2 = await db.transaction((tx) =>
      receivePurchaseOrderGoods({
        tx,
        ctx: ctxOps,
        purchaseOrderId: poOutcome.purchaseOrder.id,
        input: {
          receivedQuantity: "1.0000",
          logisticsTrackingRef: "TRK-ATL-002",
          logisticsStatus: "INSPECTED",
          expectedVersion: 2,
        },
      })
    );
    expect(recv2.purchaseOrder.status).toBe("RECEIVED");
    expect(recv2.sparePart.stockQuantity).toBe("3.0000");

    const [budgetFinal] = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id)
        )
      );
    expect(budgetFinal?.committedMinor).toBe(0);
    expect(budgetFinal?.actualMinor).toBe(1_640_000);
  }, 30_000);

  it("resolves alternative EXPENSE budget without account 5000, ignores non-EXPENSE accounts, and rejects missing/ambiguous budgets", async () => {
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

    const ccMaint = snap.costCenters.find((c) => c.code === "CC-MNT-01");
    const sealPart = snap.spareParts.find((p) => p.code === "PART-SEAL-GT01");
    const supplier = snap.suppliers.find((s) => s.code === "SUP-VALVES-01");
    const maintActor = snap.actors.find((a) => a.employeeCode === "ACT-MNT-01");
    if (!ccMaint || !sealPart || !supplier || !maintActor) {
      throw new Error("Expected Slice 5 baseline supply-chain entities.");
    }

    await db
      .update(sessions)
      .set({ activeActorId: maintActor.id })
      .where(eq(sessions.id, boot.sessionId));
    const ctxMaint = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    const fiscalYear = ctxOps.workspace.simulatedNow.getUTCFullYear();

    // Remove hardcoded "5000" code by renaming it to custom EXPENSE code "5100"
    await db
      .update(chartOfAccounts)
      .set({ code: "5100" })
      .where(
        and(
          eq(chartOfAccounts.workspaceId, boot.workspaceId),
          eq(chartOfAccounts.code, "5000")
        )
      );

    // 1. Fallback to unique EXPENSE budget ("5100") succeeds for PO + Goods Receipt
    const prFallback = await db.transaction((tx) =>
      createPurchaseRequisition({
        tx,
        ctx: ctxOps,
        input: {
          costCenterId: ccMaint.id,
          sparePartId: sealPart.id,
          quantity: "1.0000",
          justification: "Fallback EXPENSE account test.",
        },
      })
    );
    const approvedFallback = await db.transaction((tx) =>
      reviewPurchaseRequisition({
        tx,
        ctx: ctxMaint,
        requisitionId: prFallback.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );
    const poFallback = await db.transaction((tx) =>
      createPurchaseOrder({
        tx,
        ctx: ctxMaint,
        input: {
          purchaseRequisitionId: prFallback.id,
          supplierId: supplier.id,
          quoteReference: "QT-ALT-5100",
          expectedPrVersion: approvedFallback.after.version,
        },
      })
    );
    expect(poFallback.purchaseOrder.status).toBe("OPEN");

    const recvFallback = await db.transaction((tx) =>
      receivePurchaseOrderGoods({
        tx,
        ctx: ctxOps,
        purchaseOrderId: poFallback.purchaseOrder.id,
        input: {
          receivedQuantity: "1.0000",
          logisticsTrackingRef: "TRK-ALT-5100",
          logisticsStatus: "INSPECTED",
          expectedVersion: 1,
        },
      })
    );
    expect(recvFallback.purchaseOrder.status).toBe("RECEIVED");

    const [budgetAfterFallback] = await db
      .select()
      .from(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id),
          eq(budgets.fiscalYear, fiscalYear)
        )
      );
    expect(budgetAfterFallback?.committedMinor).toBe(0);
    expect(budgetAfterFallback?.actualMinor).toBe(820_000);

    // Prepare a second approved PR to test ambiguity, non-EXPENSE isolation, and missing budget
    const prGuard = await db.transaction((tx) =>
      createPurchaseRequisition({
        tx,
        ctx: ctxOps,
        input: {
          costCenterId: ccMaint.id,
          sparePartId: sealPart.id,
          quantity: "1.0000",
          justification: "Budget guard test.",
        },
      })
    );
    const approvedGuard = await db.transaction((tx) =>
      reviewPurchaseRequisition({
        tx,
        ctx: ctxMaint,
        requisitionId: prGuard.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );

    // 2. Ambiguous multiple EXPENSE budgets (without "5000") -> 409 STATE_CONFLICT
    const [expAlt2] = await db
      .insert(chartOfAccounts)
      .values({
        workspaceId: boot.workspaceId,
        code: "5200",
        name: "Secondary Maintenance Expense",
        accountType: "EXPENSE",
        normalBalance: "DEBIT",
      })
      .returning();
    if (!expAlt2) {
      throw new Error("Failed to insert secondary EXPENSE account.");
    }
    await db.insert(budgets).values({
      workspaceId: boot.workspaceId,
      costCenterId: ccMaint.id,
      accountId: expAlt2.id,
      fiscalYear,
      currency: "USD",
      allocatedMinor: 5_000_000,
    });

    await expect(
      db.transaction((tx) =>
        createPurchaseOrder({
          tx,
          ctx: ctxMaint,
          input: {
            purchaseRequisitionId: prGuard.id,
            supplierId: supplier.id,
            quoteReference: "QT-AMBIGUOUS",
            expectedPrVersion: approvedGuard.after.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

    // 3. Only non-EXPENSE (REVENUE) budget present -> ignored, fails with 409 STATE_CONFLICT
    await db
      .delete(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id),
          eq(budgets.fiscalYear, fiscalYear)
        )
      );

    const [revAcc] = await db
      .insert(chartOfAccounts)
      .values({
        workspaceId: boot.workspaceId,
        code: "4999",
        name: "Auxiliary Revenue",
        accountType: "REVENUE",
        normalBalance: "CREDIT",
      })
      .returning();
    if (!revAcc) {
      throw new Error("Failed to insert REVENUE account.");
    }
    await db.insert(budgets).values({
      workspaceId: boot.workspaceId,
      costCenterId: ccMaint.id,
      accountId: revAcc.id,
      fiscalYear,
      currency: "USD",
      allocatedMinor: 5_000_000,
    });

    await expect(
      db.transaction((tx) =>
        createPurchaseOrder({
          tx,
          ctx: ctxMaint,
          input: {
            purchaseRequisitionId: prGuard.id,
            supplierId: supplier.id,
            quoteReference: "QT-REV-ONLY",
            expectedPrVersion: approvedGuard.after.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

    // 4. No budget rows at all -> explicit 409 STATE_CONFLICT (no silent bypass)
    await db
      .delete(budgets)
      .where(
        and(
          eq(budgets.workspaceId, boot.workspaceId),
          eq(budgets.costCenterId, ccMaint.id),
          eq(budgets.fiscalYear, fiscalYear)
        )
      );

    await expect(
      db.transaction((tx) =>
        createPurchaseOrder({
          tx,
          ctx: ctxMaint,
          input: {
            purchaseRequisitionId: prGuard.id,
            supplierId: supplier.id,
            quoteReference: "QT-NO-BUDGET",
            expectedPrVersion: approvedGuard.after.version,
          },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });
  }, 30_000);

  it("enforces Governance versioning, reproducible Exploratory Mode, QA Executions & real-data BI report", async () => {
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
    const doc = snap.documents[0];
    const adminActor = snap.actors.find((a) => a.employeeCode === "ACT-ADM-01");
    if (!doc || !adminActor) {
      throw new Error("Expected Slice 5 baseline governance & admin entities.");
    }

    // 1. Risk, HSE & Document Versioning
    const risk = await db.transaction((tx) =>
      recordRiskAssessment({
        tx,
        ctx: ctxOps,
        input: {
          facilityId: boot.summary.facilityId,
          code: "RSK-INT-02",
          title: "Separator Relief Valve Fouling",
          category: "PROCESS_SAFETY",
          likelihoodScore: 3,
          impactScore: 4,
          mitigationPlan: "Inspect PSV seat quarterly.",
        },
      })
    );
    expect(risk.riskScore).toBe(12);

    const hse = await db.transaction((tx) =>
      recordHseIncident({
        tx,
        ctx: ctxOps,
        input: {
          facilityId: boot.summary.facilityId,
          assetId: boot.summary.primaryAssetId,
          severity: "MEDIUM",
          category: "CONTAINMENT",
          description: "Small flange weep contained in drip pan.",
        },
      })
    );
    expect(hse.status).toBe("REPORTED");

    const nextContent =
      "SOP-K101 Rev 2: Require dual bearing temperature + vibration check.";
    const docVer = await db.transaction((tx) =>
      addDocumentVersion({
        tx,
        ctx: ctxOps,
        input: {
          documentId: doc.id,
          contentSummary: nextContent,
          expectedVersion: doc.version,
        },
      })
    );
    expect(docVer.document.currentVersion).toBe(2);
    expect(docVer.versionRow.checksumSha256).toBe(
      computeDocumentChecksumSha256(nextContent)
    );

    await expect(
      db.transaction((tx) =>
        addDocumentVersion({
          tx,
          ctx: ctxOps,
          input: {
            documentId: doc.id,
            contentSummary: "Stale update",
            expectedVersion: 1,
          },
        })
      )
    ).rejects.toMatchObject({ status: 409, code: "VERSION_CONFLICT" });

    // 2. Exploratory Mode & QA Executions as Admin
    await db
      .update(sessions)
      .set({ activeActorId: adminActor.id })
      .where(eq(sessions.id, boot.sessionId));
    const ctxAdmin = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    const expOutcome = await db.transaction((tx) =>
      triggerExploratoryScenario({
        tx,
        ctx: ctxAdmin,
        input: { seed: "HESPERIA-EXP-42", stepIndex: 0 },
      })
    );
    const expectedScenario = generateExploratoryAnomaly({
      seed: "HESPERIA-EXP-42",
      stepIndex: 0,
    });
    expect(expOutcome.scenario).toEqual(expectedScenario);
    expect(expOutcome.qaExecution?.executionMode).toBe("EXPLORATORY");

    const qaExec = await db.transaction((tx) =>
      recordQaExecution({
        tx,
        ctx: ctxAdmin,
        input: {
          scenario: "SLICE5-INT-ORACLE",
          executionMode: "AUTOMATED_INTEGRATION",
          step: "BI_CHECK",
          outcome: "PASSED",
          oracleResult: "All assertions matched PostgreSQL state.",
        },
      })
    );
    expect(qaExec.outcome).toBe("PASSED");

    // 3. Real-Data BI Overview Report
    const bi = await buildWorkspaceBiReport(db, ctxAdmin);
    expect(bi.exploratoryModeEnabled).toBe(true);
    expect(bi.exploratorySeed).toBe("HESPERIA-EXP-42");
    expect(bi.assets.totalAssets).toBe(2);
    expect(bi.assets.mtbf.status).toBe("NO_OCCURRENCES");
    expect(bi.tradingAndFinance.ledgerBalanced).toBe(true);
    expect(bi.supplyChain.sparePartsCount).toBe(2);
    expect(bi.supplyChain.lowStockPartsCount).toBe(1);
    expect(bi.governanceAndQa.documentsCount).toBe(1);
    expect(bi.governanceAndQa.hseIncidentsCount).toBe(1);
    expect(bi.governanceAndQa.qaExecutionsCount).toBe(2);
    expect(bi.governanceAndQa.auditTotalCount).toBeGreaterThanOrEqual(1);
  }, 30_000);
});