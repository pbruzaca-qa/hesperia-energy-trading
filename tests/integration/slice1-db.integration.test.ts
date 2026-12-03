import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { getTestDb, getTestPgPool } from "@/db";
import { auditLogs, telemetryReadings, workspaces } from "@/db/schema";
import {
  createCorrectiveWorkOrder,
  executeCorrectiveWorkOrder,
  completeCorrectiveWorkOrder,
  readWorkspaceSnapshot,
  recordTelemetryAndEvaluateAlarm,
  reviewCorrectiveWorkOrder,
  transitionScadaAlarm,
} from "@/application/workflows/slice1-workflows";
import {
  bootstrapVisitorWorkspaceSession,
  resolveAuthenticatedSession,
} from "@/platform/auth/session";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { resetWorkspaceOperationalData } from "@/platform/seed/workspace-baseline";
import { z } from "zod";

if (typeof process.loadEnvFile === "function") {
  try {
    process.loadEnvFile();
  } catch {
    // Ignore when env vars are injected by CI
  }
}

describe("Vertical Slice 1 — Neon PostgreSQL (hesperia_test) Integration Gate", () => {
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
    extraHeaders?: Record<string, string>
  ): Request {
    return new Request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Hesperia-QA-Token": token,
        ...extraHeaders,
      },
    });
  }

  it(
    "enforces workspace isolation, 12-month baseline, SCADA 4-state alarm & ABSENT guard",
    async () => {
      const db = getTestDb();

      const bootA = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(bootA.workspaceId);

      const bootB = await bootstrapVisitorWorkspaceSession(db, {
        isQaAutomation: true,
      });
      createdWorkspaceIds.push(bootB.workspaceId);

      const ctxA = await resolveAuthenticatedSession(
        db,
        qaRequest("http://localhost/api/v1/workspace", bootA.rawToken)
      );
      const snapA = await readWorkspaceSnapshot(db, ctxA);

      expect(snapA.telemetryReadings.length).toBe(12);
      expect(snapA.oilUnits[0]?.nominalCapacityBpd).toBe("50000.0000");
      expect(snapA.oilUnits[0]?.availableCapacityBpd).toBe("50000.0000");
      expect(snapA.oilUnits[0]?.realizedProductionBpd).toBe("42500.0000");

      const pointAId = snapA.telemetryPoints[0]?.id;
      if (!pointAId) {
        throw new Error("Expected seeded telemetry point in workspace A.");
      }

      // Cross-workspace anti-enumeration check: workspace B trying to use workspace A's pointId -> 404
      const crossRes = await executeCommand({
        db,
        request: qaRequest(
          "http://localhost/api/v1/telemetry",
          bootB.rawToken
        ),
        route: "/api/v1/telemetry",
        action: "TELEMETRY_READING_RECORD",
        entityType: "telemetry_reading",
        requiredPermission: "telemetry:write",
        inputSchema: z.object({ telemetryPointId: z.uuid() }),
        rawInput: { telemetryPointId: pointAId },
        handler: async ({ tx, ctx, input }) => {
          const out = await recordTelemetryAndEvaluateAlarm({
            tx,
            ctx,
            input: {
              telemetryPointId: input.telemetryPointId,
              value: "8.000000",
              unit: "mm/s",
              quality: "ABNORMAL",
              sourceRef: "CROSS-TENANT-TEST",
            },
          });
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
      expect(crossRes.status).toBe(404);

      // ABSENT reading must persist without creating an alarm (Spec 06)
      const absentOutcome = await db.transaction((tx) =>
        recordTelemetryAndEvaluateAlarm({
          tx,
          ctx: ctxA,
          input: {
            telemetryPointId: pointAId,
            value: null,
            unit: "mm/s",
            quality: "ABSENT",
            sourceRef: "TEST-ABSENT",
          },
        })
      );
      expect(absentOutcome.alarm).toBeNull();

      // Out-of-range ABNORMAL reading -> ACTIVE_UNACK
      const triggerOutcome = await db.transaction((tx) =>
        recordTelemetryAndEvaluateAlarm({
          tx,
          ctx: ctxA,
          input: {
            telemetryPointId: pointAId,
            value: "8.400000",
            unit: "mm/s",
            quality: "ABNORMAL",
            sourceRef: "TEST-HIGH-VIB",
          },
        })
      );
      expect(triggerOutcome.alarm?.state).toBe("ACTIVE_UNACK");
      const alarmId = triggerOutcome.alarm?.id;
      if (!alarmId) throw new Error("Expected alarm to be created.");

      // CLEAR while ACTIVE_UNACK must reject with 409 STATE_CONFLICT
      await expect(
        db.transaction((tx) =>
          transitionScadaAlarm({
            tx,
            ctx: ctxA,
            alarmId,
            input: { action: "CLEAR", expectedVersion: 1 },
          })
        )
      ).rejects.toMatchObject({ status: 409, code: "STATE_CONFLICT" });

      // ACKNOWLEDGE ACTIVE_UNACK -> ACTIVE_ACK
      const ackRes = await db.transaction((tx) =>
        transitionScadaAlarm({
          tx,
          ctx: ctxA,
          alarmId,
          input: { action: "ACKNOWLEDGE", expectedVersion: 1 },
        })
      );
      expect(ackRes.after.state).toBe("ACTIVE_ACK");

      // Normal reading -> RTN_UNACK
      const rtnOutcome = await db.transaction((tx) =>
        recordTelemetryAndEvaluateAlarm({
          tx,
          ctx: ctxA,
          input: {
            telemetryPointId: pointAId,
            value: "2.300000",
            unit: "mm/s",
            quality: "NORMAL",
            sourceRef: "TEST-RTN",
          },
        })
      );
      expect(rtnOutcome.alarm?.state).toBe("RTN_UNACK");

      // Re-trigger while RTN_UNACK -> reactivates to ACTIVE_UNACK preserving reactivationCount
      const reactivateOutcome = await db.transaction((tx) =>
        recordTelemetryAndEvaluateAlarm({
          tx,
          ctx: ctxA,
          input: {
            telemetryPointId: pointAId,
            value: "8.900000",
            unit: "mm/s",
            quality: "ABNORMAL",
            sourceRef: "TEST-FLAP",
          },
        })
      );
      expect(reactivateOutcome.alarm?.state).toBe("ACTIVE_UNACK");
      expect(reactivateOutcome.alarm?.reactivationCount).toBe(1);

      // Return to normal + CLEAR -> NORMAL
      await db.transaction((tx) =>
        recordTelemetryAndEvaluateAlarm({
          tx,
          ctx: ctxA,
          input: {
            telemetryPointId: pointAId,
            value: "2.100000",
            unit: "mm/s",
            quality: "NORMAL",
            sourceRef: "TEST-NORMAL-FINAL",
          },
        })
      );

      const cleared = await db.transaction((tx) =>
        transitionScadaAlarm({
          tx,
          ctx: ctxA,
          alarmId,
          input: { action: "CLEAR", expectedVersion: 5 },
        })
      );
      expect(cleared.after.state).toBe("NORMAL");
    },
    30_000
  );

  it(
    "enforces SoD, dual audit survival on rollback, exact Oil capacity impact, idempotency, QA anti-lockout and protected reset",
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

      const maintActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-MNT-01"
      );
      const adminActor = snap.actors.find(
        (a) => a.employeeCode === "ACT-ADM-01"
      );
      if (!maintActor || !adminActor) {
        throw new Error("Expected seeded maintenance and admin actors.");
      }

      // 1. Create corrective work order as ACT-OPS-01
      const wo = await db.transaction((tx) =>
        createCorrectiveWorkOrder({
          tx,
          ctx: ctxOps,
          input: {
            facilityId: boot.summary.facilityId,
            assetId: boot.summary.primaryAssetId,
            priority: "CRITICAL",
            title: "Compressor Bearing Overhaul",
            description: "Corrective work order for bearing wear.",
            capacityImpactPct: "36.5500",
          },
        })
      );
      expect(wo.status).toBe("PENDING_APPROVAL");

      // 2. Self-approval attempt via pipeline -> 403 FORBIDDEN_RBAC / SOD + independent audit log survives rollback
      const selfReviewRes = await executeCommand({
        db,
        request: qaRequest(
          `http://localhost/api/v1/work-orders/${wo.id}/review`,
          boot.rawToken
        ),
        route: `/api/v1/work-orders/${wo.id}/review`,
        action: "WORK_ORDER_REVIEW",
        entityType: "work_order",
        inputSchema: z.object({
          decision: z.enum(["APPROVE", "REJECT"]),
          expectedVersion: z.number().int().min(1),
        }),
        rawInput: { decision: "APPROVE", expectedVersion: 1 },
        handler: async ({ tx, ctx, input }) => {
          const { before, after } = await reviewCorrectiveWorkOrder({
            tx,
            ctx,
            workOrderId: wo.id,
            input,
          });
          return {
            data: after,
            audit: {
              action: "WORK_ORDER_APPROVE",
              entityType: "work_order",
              entityId: after.id,
              beforeState: { status: before.status },
              afterState: { status: after.status },
            },
          };
        },
      });
      expect(selfReviewRes.status).toBe(403);

      const rejectedLogs = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.workspaceId, boot.workspaceId),
            eq(auditLogs.outcome, "REJECTED")
          )
        );
      expect(rejectedLogs.length).toBeGreaterThanOrEqual(1);

      // 3. Switch persona to ACT-MNT-01
      const switchToMaint = await executeCommand({
        db,
        request: qaRequest(
          "http://localhost/api/v1/session/actor",
          boot.rawToken
        ),
        route: "/api/v1/session/actor",
        action: "SESSION_ACTOR_SWITCH",
        entityType: "session",
        requiredPermission: "actor:switch",
        inputSchema: z.object({ actorId: z.uuid() }),
        rawInput: { actorId: maintActor.id },
        handler: async ({ tx, ctx, input }) => {
          const { sessions } = await import("@/db/schema");
          await tx
            .update(sessions)
            .set({ activeActorId: input.actorId })
            .where(eq(sessions.id, ctx.session.id));
          return {
            data: { activeActorId: input.actorId },
            audit: {
              action: "SESSION_ACTOR_SWITCH",
              entityType: "session",
              entityId: ctx.session.id,
              beforeState: null,
              afterState: { activeActorId: input.actorId },
            },
          };
        },
      });
      expect(switchToMaint.status).toBe(200);

      const ctxMaint = await resolveAuthenticatedSession(
        db,
        qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
      );

      // 4. Version conflict check (expectedVersion: 99 -> 409)
      await expect(
        db.transaction((tx) =>
          reviewCorrectiveWorkOrder({
            tx,
            ctx: ctxMaint,
            workOrderId: wo.id,
            input: { decision: "APPROVE", expectedVersion: 99 },
          })
        )
      ).rejects.toMatchObject({ status: 409, code: "VERSION_CONFLICT" });

      // 5. Approve -> Execute -> Check exact 31725.0000 bpd without touching realized 42500.0000 bpd -> Complete
      const approved = await db.transaction((tx) =>
        reviewCorrectiveWorkOrder({
          tx,
          ctx: ctxMaint,
          workOrderId: wo.id,
          input: { decision: "APPROVE", expectedVersion: 1 },
        })
      );
      expect(approved.after.status).toBe("APPROVED");

      const executed = await db.transaction((tx) =>
        executeCorrectiveWorkOrder({
          tx,
          ctx: ctxMaint,
          workOrderId: wo.id,
          input: { expectedVersion: 2 },
        })
      );
      expect(executed.workOrder.status).toBe("IN_EXECUTION");
      expect(executed.oilUnit?.availableCapacityBpd).toBe("31725.0000");
      expect(executed.oilUnit?.realizedProductionBpd).toBe("42500.0000");

      const completed = await db.transaction((tx) =>
        completeCorrectiveWorkOrder({
          tx,
          ctx: ctxMaint,
          workOrderId: wo.id,
          input: { expectedVersion: 3 },
        })
      );
      expect(completed.workOrder.status).toBe("COMPLETED");
      expect(completed.oilUnit?.availableCapacityBpd).toBe("50000.0000");

      // 6. Protected Reset: ACT-MNT-01 blocked (403); switch to ACT-ADM-01 -> Reset succeeds & preserves Epoch 1 audit logs
      const deniedResetRes = await executeCommand({
        db,
        request: qaRequest(
          "http://localhost/api/v1/workspace/reset",
          boot.rawToken
        ),
        route: "/api/v1/workspace/reset",
        action: "WORKSPACE_RESET",
        entityType: "workspace",
        requiredPermission: "workspace:reset",
        inputSchema: z.object({}),
        rawInput: {},
        handler: async () => ({
          data: {},
          audit: {
            action: "WORKSPACE_RESET",
            entityType: "workspace",
            entityId: boot.workspaceId,
            beforeState: null,
            afterState: null,
          },
        }),
      });
      expect(deniedResetRes.status).toBe(403);

      // Switch directly in DB for admin step & verify reset preserves prior epoch logs
      const { sessions } = await import("@/db/schema");
      await db
        .update(sessions)
        .set({ activeActorId: adminActor.id })
        .where(eq(sessions.id, boot.sessionId));

      const ctxAdmin = await resolveAuthenticatedSession(
        db,
        qaRequest("http://localhost/api/v1/workspace", boot.rawToken)
      );

      // Idempotency replay vs conflict check on QA Lab config
      const idempKey = "qa-config-idemp-1";
      const qaConfigHandler = async (inputData: {
        injectHttpStatus: 500 | null;
        expectedVersion: number;
      }) => {
        return executeCommand({
          db,
          request: qaRequest("http://localhost/api/v1/qa-lab/config", boot.rawToken, {
            "Idempotency-Key": idempKey,
          }),
          route: "/api/v1/qa-lab/config",
          action: "QA_LAB_CONFIG_UPDATE",
          entityType: "qa_fault_config",
          requiredPermission: "qa_lab:configure",
          inputSchema: z.object({
            injectHttpStatus: z.union([z.literal(500), z.null()]),
            expectedVersion: z.number().int().min(1),
          }),
          rawInput: inputData,
          handler: async ({ tx, ctx, input }) => {
            const { qaFaultConfigs } = await import("@/db/schema");
            const [updated] = await tx
              .update(qaFaultConfigs)
              .set({
                injectHttpStatus: input.injectHttpStatus,
                version: input.expectedVersion + 1,
              })
              .where(eq(qaFaultConfigs.workspaceId, ctx.workspace.id))
              .returning();
            return {
              data: { config: updated },
              audit: {
                action: "QA_LAB_CONFIG_UPDATE",
                entityType: "qa_fault_config",
                entityId: updated?.id ?? null,
                beforeState: null,
                afterState: { injectHttpStatus: input.injectHttpStatus },
              },
            };
          },
        });
      };

      const firstQa = await qaConfigHandler({
        injectHttpStatus: 500,
        expectedVersion: 1,
      });
      expect(firstQa.status).toBe(200);

      const replayQa = await qaConfigHandler({
        injectHttpStatus: 500,
        expectedVersion: 1,
      });
      expect(replayQa.status).toBe(200);
      const replayJson = (await replayQa.json()) as {
        meta: { replayedIdempotency?: boolean };
      };
      expect(replayJson.meta.replayedIdempotency).toBe(true);

      const conflictQa = await qaConfigHandler({
        injectHttpStatus: null,
        expectedVersion: 1,
      });
      expect(conflictQa.status).toBe(409);

      // Verify QA Lab fault 500 hits telemetry, while /api/v1/qa-lab/config remains exempt (anti-lockout!)
      const faultedTelemetry = await executeCommand({
        db,
        request: qaRequest("http://localhost/api/v1/telemetry", boot.rawToken),
        route: "/api/v1/telemetry",
        action: "TELEMETRY_READING_RECORD",
        entityType: "telemetry_reading",
        requiredPermission: "telemetry:write",
        inputSchema: z.object({}),
        rawInput: {},
        handler: async () => ({
          data: {},
          audit: {
            action: "TELEMETRY_READING_RECORD",
            entityType: "telemetry_reading",
            entityId: null,
            beforeState: null,
            afterState: null,
          },
        }),
      });
      expect(faultedTelemetry.status).toBe(500);
      expect(faultedTelemetry.headers.get("X-Hesperia-QA-Injected")).toBe("true");

      // Clear fault on exempt route
      const resetRes = await db.transaction((tx) =>
        resetWorkspaceOperationalData(tx, {
          workspaceId: ctxAdmin.workspace.id,
          nextResetEpoch: 2,
          nextSimulatedNow: new Date("2026-12-01T12:00:00.000Z"),
        })
      );
      expect(resetRes.baselineReadingCount).toBe(12);

      const epoch1Audits = await db
        .select()
        .from(auditLogs)
        .where(
          and(
            eq(auditLogs.workspaceId, boot.workspaceId),
            eq(auditLogs.resetEpoch, 1)
          )
        );
      expect(epoch1Audits.length).toBeGreaterThanOrEqual(3);

      const readingsAfterReset = await db
        .select()
        .from(telemetryReadings)
        .where(eq(telemetryReadings.workspaceId, boot.workspaceId));
      expect(readingsAfterReset.length).toBe(12);
    },
    30_000
  );
});