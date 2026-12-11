import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { getTestDb, getTestPgPool } from "@/db";
import { auditLogs, workspaces } from "@/db/schema";
import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { GET as healthGet } from "@/app/api/health/route";
import {
  GET as qaConfigGet,
  PUT as qaConfigPut,
} from "@/app/api/v1/qa-lab/config/route";
import { POST as switchActorPost } from "@/app/api/v1/session/actor/route";
import { GET as workspaceGet } from "@/app/api/v1/workspace/route";
import { POST as oilMovementPost } from "@/app/api/v1/oil/movements/route";
import { POST as gasMovementPost } from "@/app/api/v1/gas/movements/route";
import { POST as powerGenerationPost } from "@/app/api/v1/power/generation/route";
import { POST as createTradePost } from "@/app/api/v1/trading/trades/route";
import { POST as reviewTradePost } from "@/app/api/v1/trading/trades/[id]/review/route";
import { POST as allocateSchedulePost } from "@/app/api/v1/schedules/route";
import { POST as deliverSchedulePost } from "@/app/api/v1/schedules/[id]/deliver/route";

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

describe("API Route-Level Negative Paths, RBAC/SoD, Isolation & QA Lab Anti-Lockout", () => {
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

    const globalForDb = globalThis as unknown as {
      __hesperiaPgPool?: { end: () => Promise<void> };
    };
    if (globalForDb.__hesperiaPgPool) {
      await globalForDb.__hesperiaPgPool.end();
      delete globalForDb.__hesperiaPgPool;
    }

    await getTestPgPool().end();
  });

  function jsonRequest(
    url: string,
    options: {
      method?: "GET" | "POST" | "PUT";
      token?: string;
      body?: unknown;
      rawBody?: string;
      headers?: Record<string, string>;
    } = {}
  ): Request {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      ...options.headers,
    };
    if (options.token) {
      headers["X-Hesperia-QA-Token"] = options.token;
    }

    const init: RequestInit = {
      method: options.method ?? "POST",
      headers,
    };

    if (options.rawBody !== undefined) {
      init.body = options.rawBody;
    } else if (options.body !== undefined) {
      init.body = JSON.stringify(options.body);
    }

    return new Request(url, init);
  }

  async function switchActorViaRoute(
    token: string,
    actorId: string
  ): Promise<Response> {
    return switchActorPost(
      jsonRequest("http://localhost/api/v1/session/actor", {
        method: "POST",
        token,
        body: { actorId },
      })
    );
  }

  it(
    "enforces 401 auth guards, 422 malformed JSON rejection, and 404 cross-workspace isolation across HTTP routes",
    async () => {
      const db = getTestDb();
      const bootA = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      const bootB = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(bootA.workspaceId, bootB.workspaceId);

      // 1. Unauthenticated request -> 401 UNAUTHENTICATED
      const unauthRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          body: { oilTankId: bootA.summary.oilTankId },
        })
      );
      expect(unauthRes.status).toBe(401);
      const unauthBody = (await unauthRes.json()) as {
        error: { code: string };
      };
      expect(unauthBody.error.code).toBe("UNAUTHENTICATED");

      // 2. Unrecognized QA token -> 401 INVALID_SESSION
      const badTokenRes = await workspaceGet(
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: "non-existent-token-123",
        })
      );
      expect(badTokenRes.status).toBe(401);
      const badTokenBody = (await badTokenRes.json()) as {
        error: { code: string };
      };
      expect(badTokenBody.error.code).toBe("INVALID_SESSION");

      // 3. Malformed JSON -> 422 VALIDATION_ERROR
      const malformedRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: bootA.rawToken,
          rawBody: "{not-valid-json",
        })
      );
      expect(malformedRes.status).toBe(422);
      const malformedBody = (await malformedRes.json()) as {
        error: { code: string };
      };
      expect(malformedBody.error.code).toBe("VALIDATION_ERROR");

      // 4. Cross-workspace actor switch -> 404 NOT_FOUND
      const ctxB = await resolveAuthenticatedSession(
        db,
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: bootB.rawToken,
        })
      );
      const snapB = await readWorkspaceSnapshot(db, ctxB);
      const actorInB = snapB.actors[0];
      if (!actorInB) {
        throw new Error("Expected actor in workspace B.");
      }

      const crossActorRes = await switchActorViaRoute(
        bootA.rawToken,
        actorInB.id
      );
      expect(crossActorRes.status).toBe(404);
      const crossActorBody = (await crossActorRes.json()) as {
        error: { code: string };
      };
      expect(crossActorBody.error.code).toBe("NOT_FOUND");

      // 5. Cross-workspace oil tank access -> 404 NOT_FOUND
      const crossTankRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: bootA.rawToken,
          body: {
            oilTankId: bootB.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "50.0000",
            observedUnit: "bbl",
            observedTempC: "20.00",
            sourceRef: "CROSS-WS-OIL-ATTEMPT",
            expectedVersion: 1,
          },
        })
      );
      expect(crossTankRes.status).toBe(404);
    },
    30_000
  );

  it(
    "enforces Slice 2 route-level RBAC (403), server-side Zod under bypassClientValidation (422), domain guards (422) & optimistic lock (409)",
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
      if (!opsActor || !adminActor) {
        throw new Error("Expected OPS and ADM actors.");
      }

      // Switch to Admin and enable bypassClientValidation
      const toAdmin = await switchActorViaRoute(boot.rawToken, adminActor.id);
      expect(toAdmin.status).toBe(200);

      const enableBypassRes = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: {
            bypassClientValidation: true,
            expectedVersion: 1,
          },
        })
      );
      expect(enableBypassRes.status).toBe(200);

      // Admin lacks oil:write, gas:write, power:write -> 403 FORBIDDEN_RBAC
      const oilRbacRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "100.0000",
            observedUnit: "bbl",
            observedTempC: "25.00",
            sourceRef: "RBAC-OIL-TEST",
            expectedVersion: 1,
          },
        })
      );
      expect(oilRbacRes.status).toBe(403);

      const gasRbacRes = await gasMovementPost(
        jsonRequest("http://localhost/api/v1/gas/movements", {
          token: boot.rawToken,
          body: {
            gasStreamId: boot.summary.gasStreamId,
            movementType: "RECEIPT",
            volumeSm3: "1000.0000",
            sourceRef: "RBAC-GAS-TEST",
            expectedVersion: 1,
          },
        })
      );
      expect(gasRbacRes.status).toBe(403);

      const powerRbacRes = await powerGenerationPost(
        jsonRequest("http://localhost/api/v1/power/generation", {
          token: boot.rawToken,
          body: {
            powerUnitId: boot.summary.powerUnitId,
            periodStart: "2026-12-01T08:00:00.000Z",
            periodEnd: "2026-12-01T10:00:00.000Z",
            operatingHours: "2.00",
            energyGeneratedMwh: "160.0000",
            expectedVersion: 1,
          },
        })
      );
      expect(powerRbacRes.status).toBe(403);

      // Switch back to OPS to test server-side Zod + domain validation even with bypassClientValidation=true
      const toOps = await switchActorViaRoute(boot.rawToken, opsActor.id);
      expect(toOps.status).toBe(200);

      const zodOilRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "",
            observedUnit: "liters",
            observedTempC: "25.00",
            sourceRef: "ZOD-BYPASS-CHECK",
            expectedVersion: 1,
          },
        })
      );
      expect(zodOilRes.status).toBe(422);

      const zodGasRes = await gasMovementPost(
        jsonRequest("http://localhost/api/v1/gas/movements", {
          token: boot.rawToken,
          body: {
            gasStreamId: "not-a-uuid",
            movementType: "RECEIPT",
            volumeSm3: "100.0000",
            sourceRef: "ZOD-GAS-CHECK",
            expectedVersion: 1,
          },
        })
      );
      expect(zodGasRes.status).toBe(422);

      const zodPowerRes = await powerGenerationPost(
        jsonRequest("http://localhost/api/v1/power/generation", {
          token: boot.rawToken,
          body: {
            powerUnitId: boot.summary.powerUnitId,
            periodStart: "invalid-date",
            periodEnd: "2026-12-01T10:00:00.000Z",
            operatingHours: "2.00",
            energyGeneratedMwh: "100.0000",
            expectedVersion: 1,
          },
        })
      );
      expect(zodPowerRes.status).toBe(422);

      // Domain-level negative checks -> 422
      const overOilDeliveryRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "DELIVERY",
            observedVolume: "9999999.0000",
            observedUnit: "bbl",
            observedTempC: "20.00",
            sourceRef: "OIL-OVER-DELIVERY",
            expectedVersion: 1,
          },
        })
      );
      expect(overOilDeliveryRes.status).toBe(422);

      const overGasDeliveryRes = await gasMovementPost(
        jsonRequest("http://localhost/api/v1/gas/movements", {
          token: boot.rawToken,
          body: {
            gasStreamId: boot.summary.gasStreamId,
            movementType: "DELIVERY",
            volumeSm3: "999999999.0000",
            sourceRef: "GAS-OVER-DELIVERY",
            expectedVersion: 1,
          },
        })
      );
      expect(overGasDeliveryRes.status).toBe(422);

      const invertedPowerPeriodRes = await powerGenerationPost(
        jsonRequest("http://localhost/api/v1/power/generation", {
          token: boot.rawToken,
          body: {
            powerUnitId: boot.summary.powerUnitId,
            periodStart: "2026-12-01T12:00:00.000Z",
            periodEnd: "2026-12-01T10:00:00.000Z",
            operatingHours: "2.00",
            energyGeneratedMwh: "160.0000",
            expectedVersion: 1,
          },
        })
      );
      expect(invertedPowerPeriodRes.status).toBe(422);

      // Valid oil movement -> 201, then stale expectedVersion -> 409 VERSION_CONFLICT
      const validOilRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "50.0000",
            observedUnit: "bbl",
            observedTempC: "25.00",
            sourceRef: "OIL-VALID-FOR-CONFLICT",
            expectedVersion: 1,
          },
        })
      );
      expect(validOilRes.status).toBe(201);

      const staleOilRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "10.0000",
            observedUnit: "bbl",
            observedTempC: "25.00",
            sourceRef: "OIL-STALE-VERSION",
            expectedVersion: 1,
          },
        })
      );
      expect(staleOilRes.status).toBe(409);
      const staleOilBody = (await staleOilRes.json()) as {
        error: { code: string };
      };
      expect(staleOilBody.error.code).toBe("VERSION_CONFLICT");
    },
    30_000
  );

  it(
    "enforces Slice 3 route-level negative paths across trades, review SoD/RBAC, schedules & deliveries",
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
      const oilSellContract = snap.contracts.find(
        (c) => c.contractNumber === "CTR-OIL-SELL-01"
      );
      if (!opsActor || !adminActor || !auditorActor || !oilSellContract) {
        throw new Error("Expected baseline actors and CTR-OIL-SELL-01.");
      }

      const wStart = new Date(
        boot.simulatedNow.getTime() + 24 * 3_600_000
      ).toISOString();
      const wEnd = new Date(
        boot.simulatedNow.getTime() + 30 * 3_600_000
      ).toISOString();

      // 1. Invalid trade window & zero quantity -> 422
      const badWindowRes = await createTradePost(
        jsonRequest("http://localhost/api/v1/trading/trades", {
          token: boot.rawToken,
          body: {
            contractId: oilSellContract.id,
            quantity: "100.0000",
            deliveryWindowStart: wEnd,
            deliveryWindowEnd: wStart,
          },
        })
      );
      expect(badWindowRes.status).toBe(422);

      const zeroQtyRes = await createTradePost(
        jsonRequest("http://localhost/api/v1/trading/trades", {
          token: boot.rawToken,
          body: {
            contractId: oilSellContract.id,
            quantity: "0",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      expect(zeroQtyRes.status).toBe(422);

      // 2. Create valid trade as OPS
      const createTradeRes = await createTradePost(
        jsonRequest("http://localhost/api/v1/trading/trades", {
          token: boot.rawToken,
          body: {
            contractId: oilSellContract.id,
            quantity: "100.0000",
            deliveryWindowStart: wStart,
            deliveryWindowEnd: wEnd,
          },
        })
      );
      expect(createTradeRes.ok).toBe(true);
      const createdTradeBody = (await createTradeRes.json()) as {
        data: { trade: { id: string; version: number } };
      };
      const tradeId = createdTradeBody.data.trade.id;

      // 3. Review route negative paths: non-UUID -> 404, OPS self-review -> 403, Auditor -> 403
      const badReviewIdRes = await reviewTradePost(
        jsonRequest("http://localhost/api/v1/trading/trades/not-a-uuid/review", {
          token: boot.rawToken,
          body: { decision: "APPROVE", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badReviewIdRes.status).toBe(404);

      const selfApproveRes = await reviewTradePost(
        jsonRequest(`http://localhost/api/v1/trading/trades/${tradeId}/review`, {
          token: boot.rawToken,
          body: { decision: "APPROVE", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: tradeId }) }
      );
      expect(selfApproveRes.status).toBe(403);

      await switchActorViaRoute(boot.rawToken, auditorActor.id);
      const auditorApproveRes = await reviewTradePost(
        jsonRequest(`http://localhost/api/v1/trading/trades/${tradeId}/review`, {
          token: boot.rawToken,
          body: { decision: "APPROVE", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: tradeId }) }
      );
      expect(auditorApproveRes.status).toBe(403);

      // 4. Switch to Admin: stale version -> 409, valid approve -> 200, schedule RBAC -> 403
      await switchActorViaRoute(boot.rawToken, adminActor.id);

      const staleApproveRes = await reviewTradePost(
        jsonRequest(`http://localhost/api/v1/trading/trades/${tradeId}/review`, {
          token: boot.rawToken,
          body: { decision: "APPROVE", expectedVersion: 99 },
        }),
        { params: Promise.resolve({ id: tradeId }) }
      );
      expect(staleApproveRes.status).toBe(409);

      const approveRes = await reviewTradePost(
        jsonRequest(`http://localhost/api/v1/trading/trades/${tradeId}/review`, {
          token: boot.rawToken,
          body: { decision: "APPROVE", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: tradeId }) }
      );
      expect(approveRes.status).toBe(200);

      const adminAllocRes = await allocateSchedulePost(
        jsonRequest("http://localhost/api/v1/schedules", {
          token: boot.rawToken,
          body: {
            tradeId,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: boot.summary.oilTankId,
            scheduledQuantity: "100.0000",
            expectedTradeVersion: 2,
          },
        })
      );
      expect(adminAllocRes.status).toBe(403);

      // 5. Switch to OPS: over-allocation -> 422, valid allocation -> 201, OPS deliver RBAC -> 403
      await switchActorViaRoute(boot.rawToken, opsActor.id);

      const overAllocRes = await allocateSchedulePost(
        jsonRequest("http://localhost/api/v1/schedules", {
          token: boot.rawToken,
          body: {
            tradeId,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: boot.summary.oilTankId,
            scheduledQuantity: "500.0000",
            expectedTradeVersion: 2,
          },
        })
      );
      expect(overAllocRes.status).toBe(422);

      const validAllocRes = await allocateSchedulePost(
        jsonRequest("http://localhost/api/v1/schedules", {
          token: boot.rawToken,
          body: {
            tradeId,
            sourceEntityType: "OIL_TANK",
            sourceEntityId: boot.summary.oilTankId,
            scheduledQuantity: "100.0000",
            expectedTradeVersion: 2,
          },
        })
      );
      expect(validAllocRes.status).toBe(201);
      const allocBody = (await validAllocRes.json()) as {
        data: { schedule: { id: string; version: number } };
      };
      const scheduleId = allocBody.data.schedule.id;

      const opsDeliverRes = await deliverSchedulePost(
        jsonRequest(`http://localhost/api/v1/schedules/${scheduleId}/deliver`, {
          token: boot.rawToken,
          body: { deliveredQuantity: "100.0000", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: scheduleId }) }
      );
      expect(opsDeliverRes.status).toBe(403);

      // 6. Switch to Admin: bad UUID -> 404, over-delivery -> 422, stale version -> 409
      await switchActorViaRoute(boot.rawToken, adminActor.id);

      const badDeliverIdRes = await deliverSchedulePost(
        jsonRequest("http://localhost/api/v1/schedules/not-a-uuid/deliver", {
          token: boot.rawToken,
          body: { deliveredQuantity: "50.0000", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: "not-a-uuid" }) }
      );
      expect(badDeliverIdRes.status).toBe(404);

      const overDeliverRes = await deliverSchedulePost(
        jsonRequest(`http://localhost/api/v1/schedules/${scheduleId}/deliver`, {
          token: boot.rawToken,
          body: { deliveredQuantity: "150.0000", expectedVersion: 1 },
        }),
        { params: Promise.resolve({ id: scheduleId }) }
      );
      expect(overDeliverRes.status).toBe(422);

      const staleDeliverRes = await deliverSchedulePost(
        jsonRequest(`http://localhost/api/v1/schedules/${scheduleId}/deliver`, {
          token: boot.rawToken,
          body: { deliveredQuantity: "100.0000", expectedVersion: 99 },
        }),
        { params: Promise.resolve({ id: scheduleId }) }
      );
      expect(staleDeliverRes.status).toBe(409);
    },
    30_000
  );

  it(
    "enforces QA Lab HTTP fault injection (429/504), anti-lockout exemptions (/qa-lab/config & /health) and disableIdempotency traceability",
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
      if (!opsActor || !adminActor) {
        throw new Error("Expected OPS and ADM actors.");
      }

      // 1. OPS cannot configure QA Lab -> 403
      const opsQaRes = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: { injectHttpStatus: 429, expectedVersion: 1 },
        })
      );
      expect(opsQaRes.status).toBe(403);

      // 2. Switch to Admin: check GET, stale version 409, invalid status 422, scoped 429
      await switchActorViaRoute(boot.rawToken, adminActor.id);

      const initialGetRes = await qaConfigGet(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      expect(initialGetRes.status).toBe(200);

      const staleQaRes = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: { injectHttpStatus: 429, expectedVersion: 99 },
        })
      );
      expect(staleQaRes.status).toBe(409);

      const badStatusQaRes = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: { injectHttpStatus: 503, expectedVersion: 1 },
        })
      );
      expect(badStatusQaRes.status).toBe(422);

      const scoped429Res = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: {
            injectHttpStatus: 429,
            targetRoutePattern: "/api/v1/gas",
            expectedVersion: 1,
          },
        })
      );
      expect(scoped429Res.status).toBe(200);

      // 3. Switch to OPS: /api/v1/gas/movements hits 429 QA_INJECTED_FAULT; /api/v1/oil/movements does not
      await switchActorViaRoute(boot.rawToken, opsActor.id);

      const gasFaultRes = await gasMovementPost(
        jsonRequest("http://localhost/api/v1/gas/movements", {
          token: boot.rawToken,
          body: {
            gasStreamId: boot.summary.gasStreamId,
            movementType: "RECEIPT",
            volumeSm3: "100.0000",
            sourceRef: "QA-429-TARGETED",
            expectedVersion: 1,
          },
        })
      );
      expect(gasFaultRes.status).toBe(429);
      expect(gasFaultRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");
      const gasFaultBody = (await gasFaultRes.json()) as {
        error: { code: string };
        meta: { qaInjectedFault: boolean };
      };
      expect(gasFaultBody.error.code).toBe("QA_INJECTED_FAULT");
      expect(gasFaultBody.meta.qaInjectedFault).toBe(true);

      const oilUnaffectedRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          body: {
            oilTankId: boot.summary.oilTankId,
            movementType: "RECEIPT",
            observedVolume: "10.0000",
            observedUnit: "bbl",
            observedTempC: "20.00",
            sourceRef: "QA-PATTERN-BYPASS-OIL",
            expectedVersion: 1,
          },
        })
      );
      expect(oilUnaffectedRes.status).toBe(201);

      // 4. Switch to Admin and enable global HTTP 504 fault -> verify anti-lockout on /qa-lab/config and /health
      await switchActorViaRoute(boot.rawToken, adminActor.id);

      const global504Res = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: {
            injectHttpStatus: 504,
            targetRoutePattern: null,
            expectedVersion: 2,
          },
        })
      );
      expect(global504Res.status).toBe(200);

      // Non-exempt routes fail with 504
      const blockedWorkspaceRes = await workspaceGet(
        jsonRequest("http://localhost/api/v1/workspace", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      expect(blockedWorkspaceRes.status).toBe(504);
      expect(blockedWorkspaceRes.headers.get("X-Hesperia-QA-Injected")).toBe(
        "true"
      );

      // Exempt routes remain accessible
      const exemptConfigGetRes = await qaConfigGet(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "GET",
          token: boot.rawToken,
        })
      );
      expect(exemptConfigGetRes.status).toBe(200);

      const exemptHealthRes = await healthGet();
      expect(exemptHealthRes.status).toBe(200);
      const healthBody = (await exemptHealthRes.json()) as {
        status: string;
        database: string;
      };
      expect(healthBody.status).toBe("ok");
      expect(healthBody.database).toBe("connected");

      // Recover via exempt PUT /api/v1/qa-lab/config and enable disableIdempotency
      const recoverRes = await qaConfigPut(
        jsonRequest("http://localhost/api/v1/qa-lab/config", {
          method: "PUT",
          token: boot.rawToken,
          body: {
            injectHttpStatus: null,
            disableIdempotency: true,
            expectedVersion: 3,
          },
        })
      );
      expect(recoverRes.status).toBe(200);

      // 5. Verify disableIdempotency bypasses replay on identical Idempotency-Key
      await switchActorViaRoute(boot.rawToken, opsActor.id);
      const idempKey = `bypass-idemp-${Date.now()}`;
      const oilPayload = {
        oilTankId: boot.summary.oilTankId,
        movementType: "RECEIPT",
        observedVolume: "15.0000",
        observedUnit: "bbl",
        observedTempC: "20.00",
        sourceRef: "QA-DISABLE-IDEMP",
        expectedVersion: 2,
      };

      const firstBypassRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          headers: { "Idempotency-Key": idempKey },
          body: oilPayload,
        })
      );
      expect(firstBypassRes.status).toBe(201);
      expect(firstBypassRes.headers.get("X-Hesperia-QA-Injected")).toBe("true");

      // With idempotency active this would replay 201; with disableIdempotency=true it re-executes and hits 409 VERSION_CONFLICT
      const secondBypassRes = await oilMovementPost(
        jsonRequest("http://localhost/api/v1/oil/movements", {
          token: boot.rawToken,
          headers: { "Idempotency-Key": idempKey },
          body: oilPayload,
        })
      );
      expect(secondBypassRes.status).toBe(409);

      const logs = await db
        .select()
        .from(auditLogs)
        .where(eq(auditLogs.workspaceId, boot.workspaceId));
      expect(logs.some((l) => l.eventCategory === "QA_INJECTED_FAULT")).toBe(
        true
      );
    },
    30_000
  );
});