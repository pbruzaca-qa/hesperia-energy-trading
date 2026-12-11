import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getTestDb, getTestPgPool } from "@/db";
import {
  auditLogs,
  contracts,
  oilMovements,
  oilTanks,
  qaFaultConfigs,
  telemetryReadings,
  workspaces,
} from "@/db/schema";
import {
  readWorkspaceSnapshot,
  recordTelemetryAndEvaluateAlarm,
} from "@/application/workflows/slice1-workflows";
import {
  allocateScheduleFromTrade,
  createTrade,
  deliverSchedule,
  reviewTrade,
} from "@/application/workflows/slice3-workflows";
import { buildWorkspaceBiReport } from "@/application/workflows/slice5-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { executeQuery } from "@/platform/pipeline/query-helper";
import { calculateOilThermalCorrection } from "@/platform/precision-kernel";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Oracle Audit Hardening — Concurrency Idempotency, Deliver VCF, BUY Capacity, Stale Balance & Pipeline Exceptions", () => {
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

  function qaRequest(
    url: string,
    token: string,
    extraHeaders?: Record<string, string>,
    method: "POST" | "GET" = "POST"
  ): Request {
    return new Request(url, {
      method,
      headers: {
        "Content-Type": "application/json",
        "X-Hesperia-QA-Token": token,
        ...extraHeaders,
      },
    });
  }

  it(
    "serializes 10 concurrent identical Idempotency-Key requests into 1 execution and 9 replays (zero 500s)",
    async () => {
      const db = getTestDb();
      const boot = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(boot.workspaceId);

      const pointId = boot.summary.telemetryPointId;
      const sharedIdempKey = `concurrent-idemp-${Date.now()}`;
      const telemetrySchema = z.object({
        telemetryPointId: z.uuid(),
        value: z.string(),
        unit: z.string(),
        quality: z.enum(["NORMAL", "ABNORMAL", "ABSENT", "DEGRADED", "INVALID"]),
        sourceRef: z.string(),
      });

      const payload = {
        telemetryPointId: pointId,
        value: "3.250000",
        unit: "mm/s",
        quality: "NORMAL" as const,
        sourceRef: "CONCURRENT-IDEMP-TEST",
      };

      const responses = await Promise.all(
        Array.from({ length: 10 }, () =>
          executeCommand({
            db,
            request: qaRequest("http://localhost/api/v1/telemetry", boot.rawToken, {
              "Idempotency-Key": sharedIdempKey,
            }),
            route: "/api/v1/telemetry",
            action: "TELEMETRY_READING_RECORD",
            entityType: "telemetry_reading",
            requiredPermission: "telemetry:write",
            inputSchema: telemetrySchema,
            rawInput: payload,
            handler: async ({ tx, ctx, input }) => {
              const out = await recordTelemetryAndEvaluateAlarm({
                tx,
                ctx,
                input,
              });
              return {
                status: 201,
                data: out,
                audit: {
                  action: "TELEMETRY_READING_RECORD",
                  entityType: "telemetry_reading",
                  entityId: out.reading.id,
                  beforeState: null,
                  afterState: { value: out.reading.value },
                },
              };
            },
          })
        )
      );

      expect(responses.every((r) => r.status === 201)).toBe(true);

      const bodies = (await Promise.all(
        responses.map((r) => r.json())
      )) as Array<{
        data: { reading: { id: string } };
        meta: { replayedIdempotency?: boolean };
      }>;

      const freshExecutions = bodies.filter(
        (b) => b.meta.replayedIdempotency !== true
      );
      const replayedExecutions = bodies.filter(
        (b) => b.meta.replayedIdempotency === true
      );

      expect(freshExecutions.length).toBe(1);
      expect(replayedExecutions.length).toBe(9);

      const distinctReadingIds = new Set(bodies.map((b) => b.data.reading.id));
      expect(distinctReadingIds.size).toBe(1);

      const readings = await db
        .select()
        .from(telemetryReadings)
        .where(eq(telemetryReadings.workspaceId, boot.workspaceId));
      expect(readings.length).toBe(13);

      const conflictRes = await executeCommand({
        db,
        request: qaRequest("http://localhost/api/v1/telemetry", boot.rawToken, {
          "Idempotency-Key": sharedIdempKey,
        }),
        route: "/api/v1/telemetry",
        action: "TELEMETRY_READING_RECORD",
        entityType: "telemetry_reading",
        requiredPermission: "telemetry:write",
        inputSchema: telemetrySchema,
        rawInput: { ...payload, value: "3.990000" },
        handler: async ({ tx, ctx, input }) => {
          const out = await recordTelemetryAndEvaluateAlarm({ tx, ctx, input });
          return {
            status: 201,
            data: out,
            audit: {
              action: "TELEMETRY_READING_RECORD",
              entityType: "telemetry_reading",
              entityId: out.reading.id,
              beforeState: null,
              afterState: null,
            },
          };
        },
      });
      expect(conflictRes.status).toBe(409);
    },
    30_000
  );

  it(
    "computes thermal VCF in deliverSchedule and enforces 422 BUY tank capacity limits",
    async () => {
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
      const oilSellContract = snap.contracts.find(
        (c) => c.contractNumber === "CTR-OIL-SELL-01"
      );
      const cpIberia = snap.counterparties.find(
        (c) => c.code === "CP-IBERIA-01"
      );
      const adminActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-ADM-01"
      );
      const baseTank = snap.oilTanks[0];
      if (!oilSellContract || !cpIberia || !adminActor || !baseTank) {
        throw new Error("Expected baseline trading and oil entities.");
      }

      const { sessions } = await import("@/db/schema");
      await db
        .update(sessions)
        .set({ activeActorId: adminActor.id })
        .where(eq(sessions.id, boot.sessionId));
      const ctxAdmin = await resolveAuthenticatedSession(
        db,
        qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
      );

      const [tank60F] = await db
        .insert(oilTanks)
        .values({
          workspaceId: boot.workspaceId,
          facilityId: boot.summary.facilityId,
          code: "TNK-60F-AUDIT",
          name: "60F Reference Crude Tank",
          referenceTemp: "60F",
          capacityBbl: "50000.0000",
          physicalVolumeBbl: "10000.0000",
          reservedVolumeBbl: "0.0000",
          apiGravity: "33.20",
          densityKgM3: "858.292",
          apiClassification: "LIGHT",
        })
        .returning();
      if (!tank60F) {
        throw new Error("Failed to insert 60F test tank.");
      }

      const wStart = new Date(
        boot.simulatedNow.getTime() + 24 * 3_600_000
      ).toISOString();
      const wEnd = new Date(
        boot.simulatedNow.getTime() + 30 * 3_600_000
      ).toISOString();

      const sellTrade = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: oilSellContract.id,
            quantity: "300.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: sellTrade.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      const alloc60F = await db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: sellTrade.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: tank60F.id,
            scheduledQuantity: "300.0000",
            expectedTradeVersion: 2,
          },
        })
      );
      const delivered60F = await db.transaction((tx) =>
        deliverSchedule({
          tx,
          ctx: ctxAdmin,
          scheduleId: alloc60F.schedule.id,
          input: {
            deliveredQuantity: "250.0000",
            expectedVersion: alloc60F.schedule.version,
          },
        })
      );

      const [mov60F] = await db
        .select()
        .from(oilMovements)
        .where(
          and(
            eq(oilMovements.workspaceId, boot.workspaceId),
            eq(oilMovements.sourceRef, delivered60F.schedule.scheduleNumber)
          )
        );
      expect(mov60F).toBeDefined();

      const expectedThermal = calculateOilThermalCorrection({
        observedVolume: 250,
        observedUnit: "bbl",
        observedTempC: ((60 - 32) * 5) / 9,
        apiGravity: 33.2,
      });
      expect(mov60F?.observedTempC).toBe("15.56");
      expect(mov60F?.vcfFactor).toBe(expectedThermal.vcfTo60F.toFixed(6));
      expect(mov60F?.volume60fBbl).toBe(expectedThermal.volume60fBbl.toFixed(4));
      expect(mov60F?.volume15cBbl).toBe(expectedThermal.volume15cBbl.toFixed(4));
      expect(mov60F?.volume15cBbl).not.toBe(mov60F?.volume60fBbl);

      const [buyContract] = await db
        .insert(contracts)
        .values({
          workspaceId: boot.workspaceId,
          counterpartyId: cpIberia.id,
          contractNumber: "CTR-OIL-BUY-AUDIT",
          commodity: "OIL",
          side: "BUY",
          pricingModel: "FIXED",
          fixedPriceMinor: 100,
          marketIndexId: null,
          spreadMinor: 0,
          currency: "USD",
          contractedQuantity: "100000.0000",
          quantityUnit: "bbl",
          referenceCondition: "15C",
          status: "ACTIVE",
          validFrom: new Date(boot.simulatedNow.getTime() - 7 * 24 * 3_600_000),
          validTo: new Date(boot.simulatedNow.getTime() + 90 * 24 * 3_600_000),
        })
        .returning();
      if (!buyContract) {
        throw new Error("Failed to create BUY contract.");
      }

      const overBuyTrade = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: buyContract.id,
            quantity: "60000.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: overBuyTrade.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );

      await expect(
        db.transaction((tx) =>
          allocateScheduleFromTrade({
            tx,
            ctx: ctxOps,
            input: {
              tradeId: overBuyTrade.id,
              sourceEntityType: "OIL_TANK",
              sourceEntityId: baseTank.id,
              scheduledQuantity: "60000.0000",
              expectedTradeVersion: 2,
            },
          })
        )
      ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

      const buyTrade1 = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: buyContract.id,
            quantity: "40000.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      const buyTrade2 = await db.transaction((tx) =>
        createTrade({
          tx,
          ctx: ctxOps,
          input: {
            contractId: buyContract.id,
            quantity: "20000.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: buyTrade1.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      await db.transaction((tx) =>
        reviewTrade({
          tx,
          ctx: ctxAdmin,
          tradeId: buyTrade2.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );

      const allocBuy1 = await db.transaction((tx) =>
        allocateScheduleFromTrade({
          tx,
          ctx: ctxOps,
          input: {
            tradeId: buyTrade1.id,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: baseTank.id,
            scheduledQuantity: "40000.0000",
            expectedTradeVersion: 2,
          },
        })
      );

      await expect(
        db.transaction((tx) =>
          allocateScheduleFromTrade({
            tx,
            ctx: ctxOps,
            input: {
              tradeId: buyTrade2.id,
              sourceEntityType: "OIL_TANK",
              sourceEntityId: baseTank.id,
              scheduledQuantity: "20000.0000",
              expectedTradeVersion: 2,
            },
          })
        )
      ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });

      await db
        .update(oilTanks)
        .set({ physicalVolumeBbl: "70000.0000" })
        .where(eq(oilTanks.id, baseTank.id));

      await expect(
        db.transaction((tx) =>
          deliverSchedule({
            tx,
            ctx: ctxAdmin,
            scheduleId: allocBuy1.schedule.id,
            input: {
              deliveredQuantity: "40000.0000",
              expectedVersion: allocBuy1.schedule.version,
            },
          })
        )
      ).rejects.toMatchObject({ status: 422, code: "VALIDATION_ERROR" });
    },
    30_000
  );

  it(
    "enforces deterministic, traceable staleBalanceSimulation on backend reads & writes and contains unexpected pipeline exceptions",
    async () => {
      const db = getTestDb();
      const boot = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(boot.workspaceId);

      // Enable staleBalanceSimulation in QA Lab config
      await db
        .update(qaFaultConfigs)
        .set({ staleBalanceSimulation: true, version: 2 })
        .where(eq(qaFaultConfigs.workspaceId, boot.workspaceId));

      // 1. Stale read on /api/v1/workspace
      const wsRes = await executeQuery({
        db,
        request: qaRequest(
          "http://localhost/api/v1/workspace",
          boot.rawToken,
          undefined,
          "GET"
        ),
        route: "/api/v1/workspace",
        action: "WORKSPACE_READ",
        entityType: "workspace",
        requiredPermission: "workspace:read",
        handler: async ({ db: qDb, ctx, qaEval }) =>
          readWorkspaceSnapshot(qDb, ctx, {
            simulateStaleBalance: qaEval.shouldSimulateStaleBalance,
          }),
      });
      expect(wsRes.status).toBe(200);
      expect(wsRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");
      const wsJson = (await wsRes.json()) as {
        data: {
          oilUnits: Array<{ availableCapacityBpd: string }>;
          counterparties: Array<{ creditExposureMinor: number }>;
        };
        meta: { qaInjectedFault: boolean };
      };
      expect(wsJson.meta.qaInjectedFault).toBe(true);
      expect(wsJson.data.oilUnits[0]?.availableCapacityBpd).toBe("47500.0000");
      expect(wsJson.data.counterparties[0]?.creditExposureMinor).toBe(500_000);

      // 2. Stale read on /api/v1/reports/overview
      const biRes = await executeQuery({
        db,
        request: qaRequest(
          "http://localhost/api/v1/reports/overview",
          boot.rawToken,
          undefined,
          "GET"
        ),
        route: "/api/v1/reports/overview",
        action: "REPORTS_OVERVIEW_READ",
        entityType: "report",
        requiredPermission: "reports:read",
        handler: async ({ db: qDb, ctx, qaEval }) =>
          buildWorkspaceBiReport(qDb, ctx, {
            simulateStaleBalance: qaEval.shouldSimulateStaleBalance,
          }),
      });
      expect(biRes.status).toBe(200);
      expect(biRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");
      const biJson = (await biRes.json()) as {
        data: {
          domains: { oilAvailableBpd: number };
          tradingAndFinance: { counterpartyExposureMinor: number };
        };
      };
      expect(biJson.data.domains.oilAvailableBpd).toBe(47500);
      expect(biJson.data.tradingAndFinance.counterpartyExposureMinor).toBe(
        1_000_000
      );

      // 3. Stale validation rejection (409 STATE_CONFLICT + audit log) on balance-sensitive command
      const staleCmdRes = await executeCommand({
        db,
        request: qaRequest(
          "http://localhost/api/v1/finance/settlements",
          boot.rawToken
        ),
        route: "/api/v1/finance/settlements",
        action: "FINANCE_SETTLEMENT_FINALIZE",
        entityType: "settlement",
        requiredPermission: "finance:settle",
        inputSchema: z.object({ scheduleId: z.string() }),
        rawInput: { scheduleId: "sched-1" },
        handler: async () => ({
          status: 201,
          data: {},
          audit: {
            action: "FINANCE_SETTLEMENT_FINALIZE",
            entityType: "settlement",
            entityId: null,
            beforeState: null,
            afterState: null,
          },
        }),
      });
      expect(staleCmdRes.status).toBe(409);
      expect(staleCmdRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");
      const staleBody = (await staleCmdRes.json()) as {
        error: { code: string };
        meta: { qaInjectedFault: boolean };
      };
      expect(staleBody.error.code).toBe("STATE_CONFLICT");
      expect(staleBody.meta.qaInjectedFault).toBe(true);

      // Disable staleBalanceSimulation and verify unexpected internal exception safety (Item 1.2)
      await db
        .update(qaFaultConfigs)
        .set({ staleBalanceSimulation: false, version: 3 })
        .where(eq(qaFaultConfigs.workspaceId, boot.workspaceId));

      const unexpectedRes = await executeCommand({
        db,
        request: qaRequest("http://localhost/api/v1/telemetry", boot.rawToken),
        route: "/api/v1/telemetry",
        action: "TELEMETRY_READING_RECORD",
        entityType: "telemetry_reading",
        requiredPermission: "telemetry:write",
        inputSchema: z.object({ probe: z.string() }),
        rawInput: { probe: "boom" },
        handler: async () => {
          throw new Error("Sensitive internal DB socket trace secret=xyz");
        },
      });
      expect(unexpectedRes.status).toBe(500);
      const unexpectedBody = (await unexpectedRes.json()) as {
        error: { code: string; message: string };
        meta: { correlationId: string };
      };
      expect(unexpectedBody.error.code).toBe("INTERNAL_ERROR");
      expect(unexpectedBody.error.message).not.toContain("secret=xyz");
      expect(unexpectedBody.meta.correlationId).toBeTruthy();

      const faultAudits = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, boot.workspaceId));
      expect(
        faultAudits.some((a) => a.eventCategory === "QA_INJECTED_FAULT")
      ).toBe(true);
      expect(
        faultAudits.some(
          (a) =>
            a.eventCategory === "UNEXPECTED_FAULT" && a.outcome === "FAILED"
        )
      ).toBe(true);
    },
    30_000
  );
});