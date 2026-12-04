import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, getTestPgPool } from "@/db";
import { oilTanks, workspaces } from "@/db/schema";
import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import { recordOilMovement } from "@/application/workflows/slice2-workflows";
import {
  allocateScheduleFromTrade,
  createTrade,
  deliverSchedule,
  reviewTrade,
  updateMarketIndexQuote,
} from "@/application/workflows/slice3-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Vertical Slice 3 — Trading, Pricing, SoD, Concurrency (SELECT ... FOR UPDATE) & Delivery Gate", () => {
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

  it("enforces pricing, RBAC/SoD, approval limits, concurrent SELECT FOR UPDATE allocation and partial delivery deviation", async () => {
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
    const gasContract = snap.contracts.find(
      (c) => c.contractNumber === "CTR-GAS-SELL-01"
    );
    const henryIdx = snap.marketIndices.find((m) => m.code === "HENRY_HUB");
    const tank = snap.oilTanks[0];
    const adminActor = snap.actors.find((a) => a.employeeCode === "ACT-ADM-01");

    if (!oilContract || !gasContract || !henryIdx || !tank || !adminActor) {
      throw new Error("Expected Slice 3 baseline trading entities.");
    }

    const wStart = new Date(
      boot.simulatedNow.getTime() + 24 * 3_600_000
    ).toISOString();
    const wEnd = new Date(
      boot.simulatedNow.getTime() + 30 * 3_600_000
    ).toISOString();

    // 1. Reduce physical oil inventory to 500.0000 bbl so two 300 bbl allocations compete concurrently
    await db.transaction((tx) =>
      recordOilMovement({
        tx,
        ctx: ctxOps,
        input: {
          oilTankId: tank.id,
          movementType: "DELIVERY",
          observedVolume: "44500.0000",
          observedUnit: "bbl",
          observedTempC: "15.00",
          sourceRef: "PREP-CONCURRENCY",
          expectedVersion: tank.version,
        },
      })
    );

    const [tankAfterPrep] = await db
      .select()
      .from(oilTanks)
      .where(eq(oilTanks.id, tank.id));
    expect(tankAfterPrep?.physicalVolumeBbl).toBe("500.0000");

    // 2. Create two 300 bbl trades (each USD 22,950.00) + one huge 2000 bbl trade (USD 153,000.00 > USD 100k limit)
    const trd1 = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxOps,
        input: {
          contractId: oilContract.id,
          quantity: "300.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );
    expect(trd1.notionalMinor).toBe(2_295_000);

    const trd2 = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxOps,
        input: {
          contractId: oilContract.id,
          quantity: "300.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );

    const hugeTrade = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxOps,
        input: {
          contractId: oilContract.id,
          quantity: "2000.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );

    // 3. RBAC blocks ACT-OPS-01 from approving -> 403 FORBIDDEN_RBAC
    await expect(
      db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxOps,
          tradeId: trd1.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "FORBIDDEN_RBAC" });

    // Switch to ACT-ADM-01
    const { sessions } = await import("@/db/schema");
    await db
      .update(sessions)
      .set({ activeActorId: adminActor.id })
      .where(eq(sessions.id, boot.sessionId));

    const ctxAdmin = await resolveAuthenticatedSession(
      db,
      qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
    );

    // 3b. SoD blocks self-approval even when actor holds trade:approve -> 403 SOD_VIOLATION
    const adminSelfTrade = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxAdmin,
        input: {
          contractId: oilContract.id,
          quantity: "100.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );

    await expect(
      db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: adminSelfTrade.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "SOD_VIOLATION" });

    // 4. Financial approval limit exceeded -> 403 APPROVAL_LIMIT_EXCEEDED
    await expect(
      db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: hugeTrade.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      )
    ).rejects.toMatchObject({ status: 403, code: "APPROVAL_LIMIT_EXCEEDED" });

    // Confirm both 300 bbl trades
    await db.transaction((tx) =>
      reviewTrade({
        tx,
        ctx: ctxAdmin,
        tradeId: trd1.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );
    await db.transaction((tx) =>
      reviewTrade({
        tx,
        ctx: ctxAdmin,
        tradeId: trd2.id,
        input: { decision: "APPROVE", expectedVersion: 1 },
      })
    );

    // 5. Concurrent SELECT ... FOR UPDATE allocation race on 500 bbl physical oil (300 + 300 > 500)
    const [alloc1, alloc2] = await Promise.allSettled([
      db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: trd1.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: tank.id,
            scheduledQuantity: "300.0000",
            expectedTradeVersion: 2,
          },
        })
      ),
      db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: trd2.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: tank.id,
            scheduledQuantity: "300.0000",
            expectedTradeVersion: 2,
          },
        })
      ),
    ]);

    const fulfilled = [alloc1, alloc2].filter((r) => r.status === "fulfilled");
    const rejected = [alloc1, alloc2].filter((r) => r.status === "rejected");

    expect(fulfilled.length).toBe(1);
    expect(rejected.length).toBe(1);

    const winner = fulfilled[0];
    if (!winner || winner.status !== "fulfilled") {
      throw new Error("Expected one concurrent allocation to succeed.");
    }

    // 6. Workflow D: deliver 250 bbl out of 300 bbl -> PARTIAL_DEVIATION (50 bbl), physical 250 bbl, reserved 0 bbl
    const delivered = await db.transaction((tx) =>
      deliverSchedule({
        tx,
        ctx: ctxAdmin,
        scheduleId: winner.value.schedule.id,
        input: {
          deliveredQuantity: "250.0000",
          expectedVersion: winner.value.schedule.version,
        },
      })
    );

    expect(delivered.schedule.status).toBe("PARTIAL_DEVIATION");
    expect(delivered.schedule.deviationQuantity).toBe("50.0000");
    expect(delivered.trade.status).toBe("DELIVERED");

    const [tankFinal] = await db
      .select()
      .from(oilTanks)
      .where(eq(oilTanks.id, tank.id));
    expect(tankFinal?.physicalVolumeBbl).toBe("250.0000");
    expect(tankFinal?.reservedVolumeBbl).toBe("0.0000");

    // 7. Floating index quote update propagates to subsequent gas trade pricing
    await db.transaction((tx) =>
      updateMarketIndexQuote({
        tx,
        ctx: ctxAdmin,
        indexId: henryIdx.id,
        input: { latestPriceMinor: 400, expectedVersion: henryIdx.version },
      })
    );

    const gasTrade = await db.transaction((tx) =>
      createTrade({
        tx,
        ctx: ctxOps,
        input: {
          contractId: gasContract.id,
          quantity: "1000.0000",
          deliveryWindowStart: wStart,
          deliveryWindowEnd: wEnd,
        },
      })
    );
    // 400 + spread 50 = 450 minor/unit
    expect(gasTrade.unitPriceMinor).toBe(450);
    expect(gasTrade.notionalMinor).toBe(450_000);
  }, 30_000);
});