import { createHash, randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import type { NextResponse } from "next/server";
import type { z } from "zod";
import { getDb, type HesperiaDb, type HesperiaTransaction } from "@/db";
import { idempotencyRecords } from "@/db/schema";
import {
  recordAuditIndependent,
  recordAuditInTx,
  type AuditEntryInput,
  type AuditEventCategory,
} from "@/platform/audit/audit-service";
import {
  resolveAuthenticatedSession,
  type AuthenticatedContext,
} from "@/platform/auth/session";
import {
  buildErrorResponse,
  buildSuccessResponse,
  computeCanonicalRequestHash,
  HesperiaAppError,
  type ErrorEnvelope,
  type ResponseMeta,
  type SuccessEnvelope,
} from "@/platform/http/envelope";
import {
  evaluateQaFaultConfig,
  isStaleBalanceCommandRoute,
  type QaFaultEvaluation,
} from "@/platform/qa-lab/fault-injection";

export type CommandAuditMetadata = {
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  eventCategory?: AuditEventCategory;
};

export type CommandHandlerResult<TOutput> = {
  status?: number;
  data: TOutput;
  audit: CommandAuditMetadata;
};

export type ExecuteCommandParams<TInput, TOutput> = {
  request: Request;
  route: string;
  action: string;
  entityType: string;
  requiredPermission?: string;
  inputSchema: z.ZodType<TInput>;
  rawInput: unknown;
  db?: HesperiaDb;
  handler: (params: {
    tx: HesperiaTransaction;
    ctx: AuthenticatedContext;
    input: TInput;
    correlationId: string;
  }) => Promise<CommandHandlerResult<TOutput>>;
};

function computeIdempotencyAdvisoryLockKey(
  workspaceId: string,
  route: string,
  idempotencyKey: string
): string {
  const digest = createHash("sha256")
    .update(`${workspaceId}\0${route}\0${idempotencyKey}`)
    .digest();
  return digest.readBigInt64BE(0).toString();
}

async function safeRecordAuditIndependent(
  entry: AuditEntryInput,
  db: HesperiaDb
): Promise<void> {
  try {
    await recordAuditIndependent(entry, db);
  } catch (auditErr) {
    console.error("[hesperia:audit] Failed to persist independent audit log", {
      correlationId: entry.correlationId,
      action: entry.action,
      error: auditErr instanceof Error ? auditErr.message : "unknown",
    });
  }
}

export async function executeCommand<TInput, TOutput>(
  params: ExecuteCommandParams<TInput, TOutput>
): Promise<NextResponse<SuccessEnvelope<TOutput> | ErrorEnvelope>> {
  const correlationId =
    params.request.headers.get("X-Hesperia-Correlation-Id")?.trim() ||
    randomUUID();

  let db: HesperiaDb;
  try {
    db = params.db ?? getDb();
  } catch {
    return buildErrorResponse({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Database connection could not be initialized.",
      meta: {
        correlationId,
        recordedAt: new Date().toISOString(),
        qaInjectedFault: false,
      },
    });
  }

  let ctx: AuthenticatedContext;
  try {
    ctx = await resolveAuthenticatedSession(db, params.request);
  } catch (err) {
    if (err instanceof HesperiaAppError) {
      return buildErrorResponse({
        status: err.status,
        code: err.code,
        message: err.message,
        details: err.details,
        meta: {
          correlationId,
          recordedAt: new Date().toISOString(),
          qaInjectedFault: err.qaInjectedFault,
        },
      });
    }
    return buildErrorResponse({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "Failed to resolve session.",
      meta: {
        correlationId,
        recordedAt: new Date().toISOString(),
        qaInjectedFault: false,
      },
    });
  }

  const baseMeta = (qaInjectedFault = false): ResponseMeta => ({
    correlationId,
    workspaceId: ctx.workspace.id,
    resetEpoch: ctx.workspace.resetEpoch,
    simulatedAt: ctx.workspace.simulatedNow.toISOString(),
    recordedAt: new Date().toISOString(),
    qaInjectedFault,
  });

  try {
    // 1. QA Lab Fault Injection check (exempt routes are automatically skipped)
    const qaEval: QaFaultEvaluation = await evaluateQaFaultConfig(
      db,
      ctx.workspace.id,
      params.route
    );

    if (qaEval.shouldInjectHttpStatus !== null) {
      const faultStatus = qaEval.shouldInjectHttpStatus;
      const faultMsg = `QA Lab injected simulated HTTP ${faultStatus} fault on ${params.route}.`;

      await safeRecordAuditIndependent(
        {
          workspaceId: ctx.workspace.id,
          resetEpoch: ctx.workspace.resetEpoch,
          sessionId: ctx.session.id,
          actorId: ctx.actor.id,
          correlationId,
          eventCategory: "QA_INJECTED_FAULT",
          action: params.action,
          entityType: params.entityType,
          entityId: null,
          beforeState: null,
          afterState: { injectedHttpStatus: faultStatus, route: params.route },
          outcome: "FAILED",
          reason: faultMsg,
          qaInjectedFault: true,
          simulatedAt: ctx.workspace.simulatedNow,
        },
        db
      );

      return buildErrorResponse({
        status: faultStatus,
        code: "QA_INJECTED_FAULT",
        message: faultMsg,
        meta: baseMeta(true),
      });
    }

    // 2. Server-side Zod validation (always enforced regardless of client bypass flag)
    const parsed = params.inputSchema.safeParse(params.rawInput);
    if (!parsed.success) {
      const issues = parsed.error.issues.map((issue) => ({
        path: issue.path.join("."),
        message: issue.message,
      }));

      await safeRecordAuditIndependent(
        {
          workspaceId: ctx.workspace.id,
          resetEpoch: ctx.workspace.resetEpoch,
          sessionId: ctx.session.id,
          actorId: ctx.actor.id,
          correlationId,
          eventCategory: "BUSINESS",
          action: params.action,
          entityType: params.entityType,
          entityId: null,
          beforeState: null,
          afterState: { validationIssues: issues },
          outcome: "REJECTED",
          reason: "Server-side validation failed.",
          qaInjectedFault: false,
          simulatedAt: ctx.workspace.simulatedNow,
        },
        db
      );

      return buildErrorResponse({
        status: 422,
        code: "VALIDATION_ERROR",
        message: "Request payload failed server-side validation.",
        details: issues,
        meta: baseMeta(false),
      });
    }

    // 3. Server-side RBAC check
    if (
      params.requiredPermission &&
      !ctx.permissions.has(params.requiredPermission)
    ) {
      const reason = `Actor ${ctx.actor.employeeCode} (${ctx.role.code}) lacks required permission: ${params.requiredPermission}.`;

      await safeRecordAuditIndependent(
        {
          workspaceId: ctx.workspace.id,
          resetEpoch: ctx.workspace.resetEpoch,
          sessionId: ctx.session.id,
          actorId: ctx.actor.id,
          correlationId,
          eventCategory: "BUSINESS",
          action: params.action,
          entityType: params.entityType,
          entityId: null,
          beforeState: null,
          afterState: {
            roleCode: ctx.role.code,
            requiredPermission: params.requiredPermission,
          },
          outcome: "REJECTED",
          reason,
          qaInjectedFault: false,
          simulatedAt: ctx.workspace.simulatedNow,
        },
        db
      );

      return buildErrorResponse({
        status: 403,
        code: "FORBIDDEN_RBAC",
        message: reason,
        meta: baseMeta(false),
      });
    }

    // 4. QA Lab Stale Balance validation guard on balance-sensitive commands
    if (
      qaEval.shouldSimulateStaleBalance &&
      isStaleBalanceCommandRoute(params.route)
    ) {
      const staleReason = `QA Lab simulated stale balance validation conflict on ${params.route}: cached balance differs from current transactional state.`;

      await safeRecordAuditIndependent(
        {
          workspaceId: ctx.workspace.id,
          resetEpoch: ctx.workspace.resetEpoch,
          sessionId: ctx.session.id,
          actorId: ctx.actor.id,
          correlationId,
          eventCategory: "QA_INJECTED_FAULT",
          action: params.action,
          entityType: params.entityType,
          entityId: null,
          beforeState: null,
          afterState: {
            errorCode: "STATE_CONFLICT",
            staleBalanceSimulation: true,
            route: params.route,
          },
          outcome: "REJECTED",
          reason: staleReason,
          qaInjectedFault: true,
          simulatedAt: ctx.workspace.simulatedNow,
        },
        db
      );

      return buildErrorResponse({
        status: 409,
        code: "STATE_CONFLICT",
        message: staleReason,
        meta: baseMeta(true),
      });
    }

    // 5. Atomic Idempotency (advisory-locked inside TX) + Business TX + ACID audit
    const idempotencyKey = params.request.headers.get("Idempotency-Key")?.trim();
    const requestHash = computeCanonicalRequestHash(params.route, parsed.data);
    const idempotencyBypassActive =
      Boolean(idempotencyKey) && qaEval.disableIdempotency;

    const txOutcome = await db.transaction(async (tx) => {
      if (idempotencyKey && !qaEval.disableIdempotency) {
        const lockKey = computeIdempotencyAdvisoryLockKey(
          ctx.workspace.id,
          params.route,
          idempotencyKey
        );
        await tx.execute(
          sql`SELECT pg_advisory_xact_lock(${sql.raw(lockKey)}::bigint)`
        );

        const [existing] = await tx
          .select()
          .from(idempotencyRecords)
          .where(
            and(
              eq(idempotencyRecords.workspaceId, ctx.workspace.id),
              eq(idempotencyRecords.route, params.route),
              eq(idempotencyRecords.idempotencyKey, idempotencyKey),
              eq(idempotencyRecords.qaIdempotencyBypassed, false)
            )
          )
          .limit(1);

        if (existing) {
          if (existing.requestHash !== requestHash) {
            throw new HesperiaAppError({
              status: 409,
              code: "IDEMPOTENCY_CONFLICT",
              message:
                "Idempotency-Key reuse with divergent request payload is forbidden.",
              details: { idempotencyKey },
            });
          }

          const stored = existing.responseBody as SuccessEnvelope<TOutput>;
          return {
            status: existing.responseStatus,
            data: stored.data,
            meta: {
              ...stored.meta,
              correlationId,
              replayedIdempotency: true,
            },
          };
        }
      }

      const result = await params.handler({
        tx,
        ctx,
        input: parsed.data,
        correlationId,
      });

      const responseStatus = result.status ?? 200;
      const responseMeta = baseMeta(idempotencyBypassActive);

      await recordAuditInTx(tx, {
        workspaceId: ctx.workspace.id,
        resetEpoch: ctx.workspace.resetEpoch,
        sessionId: ctx.session.id,
        actorId: ctx.actor.id,
        correlationId,
        eventCategory:
          result.audit.eventCategory ??
          (idempotencyBypassActive ? "QA_INJECTED_FAULT" : "BUSINESS"),
        action: result.audit.action,
        entityType: result.audit.entityType,
        entityId: result.audit.entityId,
        beforeState: result.audit.beforeState,
        afterState: result.audit.afterState,
        outcome: "SUCCESS",
        reason: idempotencyBypassActive
          ? "Executed with QA Lab idempotency bypass enabled."
          : null,
        qaInjectedFault: idempotencyBypassActive,
        simulatedAt: ctx.workspace.simulatedNow,
      });

      const envelopeBody: SuccessEnvelope<TOutput> = {
        data: result.data,
        meta: responseMeta,
      };

      if (idempotencyKey) {
        await tx.insert(idempotencyRecords).values({
          workspaceId: ctx.workspace.id,
          idempotencyKey,
          route: params.route,
          requestHash,
          responseStatus,
          responseBody: envelopeBody as unknown as Record<string, unknown>,
          qaIdempotencyBypassed: qaEval.disableIdempotency,
        });
      }

      return {
        status: responseStatus,
        data: result.data,
        meta: responseMeta,
      };
    });

    return buildSuccessResponse(txOutcome);
  } catch (err) {
    if (err instanceof HesperiaAppError) {
      await safeRecordAuditIndependent(
        {
          workspaceId: ctx.workspace.id,
          resetEpoch: ctx.workspace.resetEpoch,
          sessionId: ctx.session.id,
          actorId: ctx.actor.id,
          correlationId,
          eventCategory: err.qaInjectedFault ? "QA_INJECTED_FAULT" : "BUSINESS",
          action: params.action,
          entityType: params.entityType,
          entityId: null,
          beforeState: null,
          afterState:
            err.details !== undefined
              ? { errorCode: err.code, details: err.details }
              : { errorCode: err.code },
          outcome: "REJECTED",
          reason: err.message,
          qaInjectedFault: err.qaInjectedFault,
          simulatedAt: ctx.workspace.simulatedNow,
        },
        db
      );

      return buildErrorResponse({
        status: err.status,
        code: err.code,
        message: err.message,
        details: err.details,
        meta: baseMeta(err.qaInjectedFault),
      });
    }

    const safeErrorMessage =
      err instanceof Error ? err.message : "Unexpected server execution failure.";

    await safeRecordAuditIndependent(
      {
        workspaceId: ctx.workspace.id,
        resetEpoch: ctx.workspace.resetEpoch,
        sessionId: ctx.session.id,
        actorId: ctx.actor.id,
        correlationId,
        eventCategory: "UNEXPECTED_FAULT",
        action: params.action,
        entityType: params.entityType,
        entityId: null,
        beforeState: null,
        afterState: null,
        outcome: "FAILED",
        reason: safeErrorMessage,
        qaInjectedFault: false,
        simulatedAt: ctx.workspace.simulatedNow,
      },
      db
    );

    return buildErrorResponse({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred while executing the command.",
      meta: baseMeta(false),
    });
  }
}