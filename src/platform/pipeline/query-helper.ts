import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { getDb, type HesperiaDb } from "@/db";
import {
  recordAuditIndependent,
  type AuditEntryInput,
} from "@/platform/audit/audit-service";
import {
  resolveAuthenticatedSession,
  type AuthenticatedContext,
} from "@/platform/auth/session";
import {
  buildErrorResponse,
  buildSuccessResponse,
  HesperiaAppError,
  type ErrorEnvelope,
  type ResponseMeta,
  type SuccessEnvelope,
} from "@/platform/http/envelope";
import {
  evaluateQaFaultConfig,
  isStaleBalanceReadRoute,
  type QaFaultEvaluation,
} from "@/platform/qa-lab/fault-injection";

export async function readJsonBody(
  request: Request,
  allowEmptyObject = false
): Promise<unknown> {
  try {
    const rawText = await request.text();
    if (rawText.trim() === "") {
      return allowEmptyObject ? {} : null;
    }
    return JSON.parse(rawText) as unknown;
  } catch {
    return null;
  }
}

async function safeRecordAuditIndependent(
  entry: AuditEntryInput,
  db: HesperiaDb
): Promise<void> {
  try {
    await recordAuditIndependent(entry, db);
  } catch (auditErr) {
    console.error("[hesperia:audit] Failed to persist query audit log", {
      correlationId: entry.correlationId,
      action: entry.action,
      error: auditErr instanceof Error ? auditErr.message : "unknown",
    });
  }
}

export async function executeQuery<TOutput>(params: {
  request: Request;
  route: string;
  action: string;
  entityType: string;
  requiredPermission?: string;
  db?: HesperiaDb;
  handler: (params: {
    db: HesperiaDb;
    ctx: AuthenticatedContext;
    correlationId: string;
    qaEval: QaFaultEvaluation;
  }) => Promise<TOutput>;
}): Promise<NextResponse<SuccessEnvelope<TOutput> | ErrorEnvelope>> {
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
    const qaEval = await evaluateQaFaultConfig(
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

    const data = await params.handler({ db, ctx, correlationId, qaEval });
    const staleReadInjected =
      qaEval.shouldSimulateStaleBalance &&
      isStaleBalanceReadRoute(params.route);

    return buildSuccessResponse({
      status: 200,
      data,
      meta: baseMeta(staleReadInjected),
    });
  } catch (err) {
    if (err instanceof HesperiaAppError) {
      return buildErrorResponse({
        status: err.status,
        code: err.code,
        message: err.message,
        details: err.details,
        meta: baseMeta(err.qaInjectedFault),
      });
    }
    return buildErrorResponse({
      status: 500,
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred while reading workspace data.",
      meta: baseMeta(false),
    });
  }
}
