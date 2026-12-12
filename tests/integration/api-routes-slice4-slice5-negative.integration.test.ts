import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, getTestPgPool } from "@/db";
import { documents, workspaces } from "@/db/schema";
import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import {
  allocateScheduleFromTrade,
  createTrade,
  deliverSchedule,
  reviewTrade,
} from "@/application/workflows/slice3-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { POST as switchActorPost } from "@/app/api/v1/session/actor/route";
import { POST as settlementPost } from "@/app/api/v1/finance/settlements/route";
import { POST as invoiceCreatePost } from "@/app/api/v1/finance/invoices/route";
import { POST as invoiceIssuePost } from "@/app/api/v1/finance/invoices/[id]/issue/route";
import { POST as paymentPost } from "@/app/api/v1/finance/payments/route";
import { POST as prCreatePost } from "@/app/api/v1/supply-chain/requisitions/route";
import { POST as prReviewPost } from "@/app/api/v1/supply-chain/requisitions/[id]/review/route";
import { POST as poCreatePost } from "@/app/api/v1/supply-chain/purchase-orders/route";
import { POST as poReceivePost } from "@/app/api/v1/supply-chain/purchase-orders/[id]/receive/route";
import { POST as governancePost } from "@/app/api/v1/governance/records/route";
import { POST as workspaceResetPost } from "@/app/api/v1/workspace/reset/route";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

vi.mock("@/db", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/db")>();
  return {
    ...actual,
    getDb: () => actual.getTestDb(),
    getPgPool: () => actual.getTestPgPool(),
  };
});

describe("API Route-Level Negative Paths — Slices 4 & 5 (Finance, Supply Chain, Governance & Reset)", () => {
  const createdWorkspaceIds: string[] = [];
  let prevQaTokenEnv: string | undefined;
  let prevDatabaseUrl: string | undefined;

  beforeAll(() => {
    prevQaTokenEnv = process.env.QA_AUTOMATION_TOKEN_ENABLED;
    prevDatabaseUrl = process.env.DATABASE_URL;

    if (!process.env.TEST_DATABASE_URL) {
      throw new Error(
        "TEST_DATABASE_URL must be configured to run integration tests."
      );
    }

    process.env.QA_AUTOMATION_TOKEN_ENABLED = "true";
    process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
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

    if (prevDatabaseUrl === undefined) {
      delete process.env.DATABASE_URL;
    } else {
      process.env.DATABASE_URL = prevDatabaseUrl;
    }

    await getTestPgPool().end();
  });

  function jsonRequest(
    url: string,
    options: {
      method?: "GET" | "POST" | "PUT";
      token?: string;
      body?: unknown;
    } = {}
  ): Request {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (options.token) {
      headers["X-Hesperia-QA-Token"] = options.token;
    }

    return new Request(url, {
      method: options.method ?? "POST",
      headers,
      body:
        options.body !== undefined ? JSON.stringify(options.body) : undefined,
    });
  }

  async function switchActorViaRoute(
    token: string,
    actorId: string
  ): Promise<Response> {
    return switchActorPost(
      jsonRequest("http://localhost/api/v1/session/actor", {
        token,
        body: { actorId },
      })
    );
  }

  it(
    "enforces Slice 4 route-level negative paths across settlements, invoices, issuance & payments",
    async () => {
      const db = getTestDb();
      const boot = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(boot.workspaceId);

      const ctxOps = await resolveAuthenticatedSession(
        db,
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      const snap = await readWorkspaceSnapshot(db, ctxOps);

      const opsActor = snap.actors.find((a) => a.employeeCode === "ACT-OPS-01");
      const adminActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-ADM-01"
      );
      const auditorActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-AUD-01"
      );
      const oilContract = snap.contracts.find(
        (c) => c.contractNumber === "CTR-OIL-SELL-01"
      );
      const ccOps = snap.costCenters.find((c) => c.code === "CC-OPS-01");

      if (
        !opsActor ||
        !adminActor ||
        !auditorActor ||
        !oilContract ||
        !ccOps
      ) {
        throw new Error("Expected baseline Slice 4 entities.");
      }

      // Prepare 1 delivered schedule and 1 scheduled-only schedule via workflows
      await switchActorViaRoute(boot.rawToken, adminActor.id);
      const ctxAdmin = await resolveAuthenticatedSession(
        db,
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      await switchActorViaRoute(boot.rawToken, opsActor.id);

      const wStart = new Date(
        boot.simulatedNow.getTime() + 24 * 3_600_000
      ).toISOString();
      const wEnd = new Date(
        boot.simulatedNow.getTime() + 30 * 3_600_000
      ).toISOString();

      const tradeDelivered = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: oilContract.id,
            quantity: "200.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: tradeDelivered.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      const allocDelivered = await db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: tradeDelivered.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: boot.summary.oilTankId,
            scheduledQuantity: "200.0000",
            expectedTradeVersion: 2,
          },
        })
      );
      await db.transaction((tx) =>
        deliverSchedule({
          tx,
          ctx: ctxAdmin,
          scheduleId: allocDelivered.schedule.id,
          input: {
            deliveredQuantity: "200.0000",
            expectedVersion: allocDelivered.schedule.version,
          },
        })
      );

      const tradeScheduledOnly = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: oilContract.id,
            quantity: "100.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: tradeScheduledOnly.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      const allocScheduledOnly = await db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: tradeScheduledOnly.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: boot.summary.oilTankId,
            scheduledQuantity: "100.0000",
            expectedTradeVersion: 2,
          },
        })
      );

      // 1. Settlement route negative paths
      const badSettlementUuid = await settlementPost(
        jsonRequest("http://localhost/api/v1/finance/settlements", {
          token: boot.rawToken,
          body: { scheduleId: "not-a-uuid" },
        })
      );
      expect(badSettlementUuid.status).toBe(422);

      const missingScheduleRes = await settlementPost(
        jsonRequest("http://localhost/api/v1/finance/settlements", {
          token: boot.rawToken,
          body: { scheduleId: "00000000-0000-4000-8000-000000000999" },
        })
      );
      expect(missingScheduleRes.status).toBe(404);

      const undeliveredSettleRes = await settlementPost(
        jsonRequest("http://localhost/api/v1/finance/settlements", {
          token: boot.rawToken,
          body: { scheduleId: allocScheduledOnly.schedule.id },
        })
      );
      expect(undeliveredSettleRes.status).toBe(409);

      await switchActorViaRoute(boot.rawToken, adminActor.id);
      const adminSettleRbac = await settlementPost(
        jsonRequest("http://localhost/api/v1/finance/settlements", {
          token: boot.rawToken,
          body: { scheduleId: allocDelivered.schedule.id },
        })
      );
      expect(adminSettleRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const settleOkRes = await settlementPost(
        jsonRequest("http://localhost/api/v1/finance/settlements", {
          token: boot.rawToken,
          body: { scheduleId: allocDelivered.schedule.id },
        })
      );
      expect(settleOkRes.status).toBe(201);
      const settleBody = (await settleOkRes.json()) as {
        data: { settlement: { id: string } };
      };
      const settlementId = settleBody.data.settlement.id;

      // 2. Invoice create route negative paths
      const dueAt = new Date(
        boot.simulatedNow.getTime() + 15 * 24 * 3_600_000
      ).toISOString();

      const badCurrencyRes = await invoiceCreatePost(
        jsonRequest("http://localhost/api/v1/finance/invoices", {
          token: boot.rawToken,
          body: {
            settlementId,
            costCenterId: ccOps.id,
            originalCurrency: "EURO",
            dueAt,
          },
        })
      );
      expect(badCurrencyRes.status).toBe(422);

      const zeroAmountInvRes = await invoiceCreatePost(
        jsonRequest("http://localhost/api/v1/finance/invoices", {
          token: boot.rawToken,
          body: {
            settlementId,
            costCenterId: ccOps.id,
            originalCurrency: "USD",
            originalAmountMinor: 0,
            dueAt,
          },
        })
      );
      expect(zeroAmountInvRes.status).toBe(422);

      await switchActorViaRoute(boot.rawToken, adminActor.id);
      const adminInvCreateRbac = await invoiceCreatePost(
        jsonRequest("http://localhost/api/v1/finance/invoices", {
          token: boot.rawToken,
          body: {
            settlementId,
            costCenterId: ccOps.id,
            originalCurrency: "USD",
            dueAt,
          },
        })
      );
      expect(adminInvCreateRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const invOkRes = await invoiceCreatePost(
        jsonRequest("http://localhost/api/v1/finance/invoices", {
          token: boot.rawToken,
          body: {
            settlementId,
            costCenterId: ccOps.id,
            originalCurrency: "USD",
            dueAt,
          },
        })
      );
      expect(invOkRes.status).toBe(201);
      const invBody = (await invOkRes.json()) as {
        data: { invoice: { id: string; version: number } };
      };
      const invoiceId = invBody.data.invoice.id;

      // 3. Invoice issue & payment negative paths
      const opsIssueRbac = await invoiceIssuePost(
        jsonRequest(
          `http://localhost/api/v1/finance/invoices/${invoiceId}/issue`,
          {
            token: boot.rawToken,
            body: { expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: invoiceId }) }
      );
      expect(opsIssueRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, auditorActor.id);
      const audIssueRbac = await invoiceIssuePost(
        jsonRequest(
          `http://localhost/api/v1/finance/invoices/${invoiceId}/issue`,
          {
            token: boot.rawToken,
            body: { expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: invoiceId }) }
      );
      expect(audIssueRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, adminActor.id);

      const badIssueIdRes = await invoiceIssuePost(
        jsonRequest("http://localhost/api/v1/finance/invoices/not-a-uuid/issue", {
          token: boot.rawToken,
          body: { expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badIssueIdRes.status).toBe(404);

      // Cannot pay DRAFT (unissued) invoice -> 409 STATE_CONFLICT
      const payDraftRes = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 1000,
            sourceRef: "PAY-BEFORE-ISSUE",
            expectedInvoiceVersion: 1,
          },
        })
      );
      expect(payDraftRes.status).toBe(409);

      const badVersionZodRes = await invoiceIssuePost(
        jsonRequest(
          `http://localhost/api/v1/finance/invoices/${invoiceId}/issue`,
          {
            token: boot.rawToken,
            body: { expectedVersion: 0 },
          }
        ),
        { params: Promise.resolve({ id: invoiceId }) }
      );
      expect(badVersionZodRes.status).toBe(422);

      const issueOkRes = await invoiceIssuePost(
        jsonRequest(
          `http://localhost/api/v1/finance/invoices/${invoiceId}/issue`,
          {
            token: boot.rawToken,
            body: { expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: invoiceId }) }
      );
      expect(issueOkRes.status).toBe(200);

      // 4. Payment route negative paths
      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const opsPayRbac = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 1000,
            sourceRef: "OPS-PAY-RBAC",
            expectedInvoiceVersion: 2,
          },
        })
      );
      expect(opsPayRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, adminActor.id);
      const zeroPayRes = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 0,
            sourceRef: "PAY-ZERO",
            expectedInvoiceVersion: 2,
          },
        })
      );
      expect(zeroPayRes.status).toBe(422);

      const overPayRes = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 999_999_999,
            sourceRef: "PAY-OVER-BALANCE",
            expectedInvoiceVersion: 2,
          },
        })
      );
      expect(overPayRes.status).toBe(422);

      const stalePayVersionRes = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 1000,
            sourceRef: "PAY-STALE-VERSION",
            expectedInvoiceVersion: 1,
          },
        })
      );
      expect(stalePayVersionRes.status).toBe(409);

      const validPartialPayRes = await paymentPost(
        jsonRequest("http://localhost/api/v1/finance/payments", {
          token: boot.rawToken,
          body: {
            invoiceId,
            amountMinor: 1000,
            sourceRef: "PAY-PARTIAL-VALID",
            expectedInvoiceVersion: 2,
          },
        })
      );
      expect(validPartialPayRes.status).toBe(201);
    },
    30_000
  );

  it(
    "enforces Slice 5 route-level negative paths across supply chain, governance & protected workspace reset",
    async () => {
      const db = getTestDb();
      const boot = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      const bootOther = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(boot.workspaceId, bootOther.workspaceId);

      const ctxOps = await resolveAuthenticatedSession(
        db,
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      const snap = await readWorkspaceSnapshot(db, ctxOps);

      const ctxOther = await resolveAuthenticatedSession(
        db,
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: bootOther.rawToken,
        })
      );
      const snapOther = await readWorkspaceSnapshot(db, ctxOther);

      const opsActor = snap.actors.find((a) => a.employeeCode === "ACT-OPS-01");
      const maintActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-MNT-01"
      );
      const adminActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-ADM-01"
      );
      const auditorActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-AUD-01"
      );
      const ccMaint = snap.costCenters.find((c) => c.code === "CC-MNT-01");
      const sealPart = snap.spareParts.find(
        (p) => p.code === "PART-SEAL-GT01"
      );
      const supplier = snap.suppliers.find((s) => s.code === "SUP-VALVES-01");
      const otherSealPart = snapOther.spareParts.find(
        (p) => p.code === "PART-SEAL-GT01"
      );
      const [docRow] = await db
        .select()
        .from(documents)
        .where(eq(documents.workspaceId, boot.workspaceId))
        .limit(1);

      if (
        !opsActor ||
        !maintActor ||
        !adminActor ||
        !auditorActor ||
        !ccMaint ||
        !sealPart ||
        !supplier ||
        !otherSealPart ||
        !docRow
      ) {
        throw new Error("Expected baseline Slice 5 entities.");
      }

      // 1. Purchase Requisition create negative paths
      const shortJustificationRes = await prCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/requisitions", {
          token: boot.rawToken,
          body: {
            costCenterId: ccMaint.id,
            sparePartId: sealPart.id,
            quantity: "2.0000",
            justification: "abc",
          },
        })
      );
      expect(shortJustificationRes.status).toBe(422);

      const crossWsPartRes = await prCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/requisitions", {
          token: boot.rawToken,
          body: {
            costCenterId: ccMaint.id,
            sparePartId: otherSealPart.id,
            quantity: "2.0000",
            justification: "Cross workspace spare part check",
          },
        })
      );
      expect(crossWsPartRes.status).toBe(404);

      await switchActorViaRoute(boot.rawToken, maintActor.id);
      const maintPrCreateRbac = await prCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/requisitions", {
          token: boot.rawToken,
          body: {
            costCenterId: ccMaint.id,
            sparePartId: sealPart.id,
            quantity: "2.0000",
            justification: "Maintenance role should not create PR",
          },
        })
      );
      expect(maintPrCreateRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const prOkRes = await prCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/requisitions", {
          token: boot.rawToken,
          body: {
            costCenterId: ccMaint.id,
            sparePartId: sealPart.id,
            quantity: "2.0000",
            justification: "Replace compressor mechanical seal kit",
          },
        })
      );
      expect(prOkRes.status).toBe(201);
      const prBody = (await prOkRes.json()) as {
        data: { requisition: { id: string } };
      };
      const prId = prBody.data.requisition.id;

      // 2. PR review & PO creation negative paths
      const badPrIdRes = await prReviewPost(
        jsonRequest(
          "http://localhost/api/v1/supply-chain/requisitions/not-a-uuid/review",
          {
            token: boot.rawToken,
            body: { decision: "APPROVE", expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badPrIdRes.status).toBe(403); // OPS lacks supply_chain:pr_approve first

      await switchActorViaRoute(boot.rawToken, auditorActor.id);
      const audPrReviewRbac = await prReviewPost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/requisitions/${prId}/review`,
          {
            token: boot.rawToken,
            body: { decision: "APPROVE", expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: prId }) }
      );
      expect(audPrReviewRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, maintActor.id);
      const badPrUuidAsMaint = await prReviewPost(
        jsonRequest(
          "http://localhost/api/v1/supply-chain/requisitions/not-a-uuid/review",
          {
            token: boot.rawToken,
            body: { decision: "APPROVE", expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badPrUuidAsMaint.status).toBe(404);

      // Cannot create PO from PENDING_APPROVAL PR -> 409 STATE_CONFLICT
      const poPendingPrRes = await poCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/purchase-orders", {
          token: boot.rawToken,
          body: {
            purchaseRequisitionId: prId,
            supplierId: supplier.id,
            quoteReference: "QT-PENDING-PR",
            expectedPrVersion: 1,
          },
        })
      );
      expect(poPendingPrRes.status).toBe(409);

      const stalePrReviewRes = await prReviewPost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/requisitions/${prId}/review`,
          {
            token: boot.rawToken,
            body: { decision: "APPROVE", expectedVersion: 99 },
          }
        ),
        { params: Promise.resolve({ id: prId }) }
      );
      expect(stalePrReviewRes.status).toBe(409);

      const prApproveRes = await prReviewPost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/requisitions/${prId}/review`,
          {
            token: boot.rawToken,
            body: { decision: "APPROVE", expectedVersion: 1 },
          }
        ),
        { params: Promise.resolve({ id: prId }) }
      );
      expect(prApproveRes.status).toBe(200);

      // 3. PO creation & goods receipt negative paths
      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const opsPoRbac = await poCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/purchase-orders", {
          token: boot.rawToken,
          body: {
            purchaseRequisitionId: prId,
            supplierId: supplier.id,
            quoteReference: "QT-OPS-RBAC",
            expectedPrVersion: 2,
          },
        })
      );
      expect(opsPoRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, maintActor.id);
      const shortQuotePoRes = await poCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/purchase-orders", {
          token: boot.rawToken,
          body: {
            purchaseRequisitionId: prId,
            supplierId: supplier.id,
            quoteReference: "Q1",
            expectedPrVersion: 2,
          },
        })
      );
      expect(shortQuotePoRes.status).toBe(422);

      const stalePrVerPoRes = await poCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/purchase-orders", {
          token: boot.rawToken,
          body: {
            purchaseRequisitionId: prId,
            supplierId: supplier.id,
            quoteReference: "QT-STALE-PR",
            expectedPrVersion: 1,
          },
        })
      );
      expect(stalePrVerPoRes.status).toBe(409);

      const poOkRes = await poCreatePost(
        jsonRequest("http://localhost/api/v1/supply-chain/purchase-orders", {
          token: boot.rawToken,
          body: {
            purchaseRequisitionId: prId,
            supplierId: supplier.id,
            quoteReference: "QT-VALID-2026",
            expectedPrVersion: 2,
          },
        })
      );
      expect(poOkRes.status).toBe(201);
      const poBody = (await poOkRes.json()) as {
        data: { purchaseOrder: { id: string } };
      };
      const poId = poBody.data.purchaseOrder.id;

      const maintReceiveRbac = await poReceivePost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/purchase-orders/${poId}/receive`,
          {
            token: boot.rawToken,
            body: {
              receivedQuantity: "1.0000",
              logisticsTrackingRef: "TRK-MNT-RBAC",
              logisticsStatus: "DELIVERED_TO_SITE",
              expectedVersion: 1,
            },
          }
        ),
        { params: Promise.resolve({ id: poId }) }
      );
      expect(maintReceiveRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const badPoUuidRes = await poReceivePost(
        jsonRequest(
          "http://localhost/api/v1/supply-chain/purchase-orders/not-a-uuid/receive",
          {
            token: boot.rawToken,
            body: {
              receivedQuantity: "1.0000",
              logisticsTrackingRef: "TRK-BAD-UUID",
              logisticsStatus: "DELIVERED_TO_SITE",
              expectedVersion: 1,
            },
          }
        ),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badPoUuidRes.status).toBe(404);

      const overReceiveRes = await poReceivePost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/purchase-orders/${poId}/receive`,
          {
            token: boot.rawToken,
            body: {
              receivedQuantity: "99999.0000",
              logisticsTrackingRef: "TRK-OVER-QTY",
              logisticsStatus: "DELIVERED_TO_SITE",
              expectedVersion: 1,
            },
          }
        ),
        { params: Promise.resolve({ id: poId }) }
      );
      expect(overReceiveRes.status).toBe(422);

      const staleReceiveRes = await poReceivePost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/purchase-orders/${poId}/receive`,
          {
            token: boot.rawToken,
            body: {
              receivedQuantity: "1.0000",
              logisticsTrackingRef: "TRK-STALE-VER",
              logisticsStatus: "DELIVERED_TO_SITE",
              expectedVersion: 99,
            },
          }
        ),
        { params: Promise.resolve({ id: poId }) }
      );
      expect(staleReceiveRes.status).toBe(409);

      const validPartialReceiveRes = await poReceivePost(
        jsonRequest(
          `http://localhost/api/v1/supply-chain/purchase-orders/${poId}/receive`,
          {
            token: boot.rawToken,
            body: {
              receivedQuantity: "1.0000",
              logisticsTrackingRef: "TRK-PARTIAL-01",
              logisticsStatus: "INSPECTED",
              expectedVersion: 1,
            },
          }
        ),
        { params: Promise.resolve({ id: poId }) }
      );
      expect(validPartialReceiveRes.status).toBe(201);

      // 4. Governance route negative paths
      await switchActorViaRoute(boot.rawToken, auditorActor.id);
      const audGovRbac = await governancePost(
        jsonRequest("http://localhost/api/v1/governance/records", {
          token: boot.rawToken,
          body: {
            recordKind: "RISK",
            facilityId: boot.summary.facilityId,
            code: "RSK-AUD-RBAC",
            title: "Auditor cannot write governance",
            category: "OPERATIONAL",
            likelihoodScore: 2,
            impactScore: 2,
            mitigationPlan: "Reject via RBAC",
          },
        })
      );
      expect(audGovRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const invalidRiskScoreRes = await governancePost(
        jsonRequest("http://localhost/api/v1/governance/records", {
          token: boot.rawToken,
          body: {
            recordKind: "RISK",
            facilityId: boot.summary.facilityId,
            code: "RSK-BAD-SCORE",
            title: "Score out of range",
            category: "OPERATIONAL",
            likelihoodScore: 6,
            impactScore: 3,
            mitigationPlan: "Check server Zod range 1..5",
          },
        })
      );
      expect(invalidRiskScoreRes.status).toBe(422);

      const staleDocVersionRes = await governancePost(
        jsonRequest("http://localhost/api/v1/governance/records", {
          token: boot.rawToken,
          body: {
            recordKind: "DOCUMENT_VERSION",
            documentId: docRow.id,
            contentSummary: "Attempted update with stale version",
            expectedVersion: 99,
          },
        })
      );
      expect(staleDocVersionRes.status).toBe(409);

      // 5. Protected workspace reset negative & happy paths
      const opsResetRbac = await workspaceResetPost(
        jsonRequest("http://localhost/api/v1/workspace/reset", {
          token: boot.rawToken,
          body: { reason: "OPS unauthorized reset" },
        })
      );
      expect(opsResetRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, maintActor.id);
      const maintResetRbac = await workspaceResetPost(
        jsonRequest("http://localhost/api/v1/workspace/reset", {
          token: boot.rawToken,
          body: { reason: "MNT unauthorized reset" },
        })
      );
      expect(maintResetRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, auditorActor.id);
      const audResetRbac = await workspaceResetPost(
        jsonRequest("http://localhost/api/v1/workspace/reset", {
          token: boot.rawToken,
          body: { reason: "AUD unauthorized reset" },
        })
      );
      expect(audResetRbac.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, adminActor.id);
      const shortResetReasonRes = await workspaceResetPost(
        jsonRequest("http://localhost/api/v1/workspace/reset", {
          token: boot.rawToken,
          body: { reason: "ab" },
        })
      );
      expect(shortResetReasonRes.status).toBe(422);

      const adminResetOkRes = await workspaceResetPost(
        jsonRequest("http://localhost/api/v1/workspace/reset", {
          token: boot.rawToken,
          body: { reason: "Route-level protected reset verification" },
        })
      );
      expect(adminResetOkRes.status).toBe(200);
      const resetBody = (await adminResetOkRes.json()) as {
        data: { resetEpoch: number };
      };
      expect(resetBody.data.resetEpoch).toBe(2);
    },
    30_000
  );
});