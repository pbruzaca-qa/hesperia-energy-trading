import { getDb, type HesperiaDb, type HesperiaTransaction } from "@/db";
import { auditLogs } from "@/db/schema";

export type AuditEventCategory =
  | "BUSINESS"
  | "TECHNICAL"
  | "UNEXPECTED_FAULT"
  | "QA_INJECTED_FAULT";

export type AuditOutcome = "SUCCESS" | "REJECTED" | "FAILED";

export type AuditEntryInput = {
  workspaceId: string;
  resetEpoch: number;
  sessionId: string | null;
  actorId: string | null;
  correlationId: string;
  eventCategory: AuditEventCategory;
  action: string;
  entityType: string;
  entityId: string | null;
  beforeState: Record<string, unknown> | null;
  afterState: Record<string, unknown> | null;
  outcome: AuditOutcome;
  reason: string | null;
  qaInjectedFault: boolean;
  simulatedAt: Date;
};

export async function recordAuditInTx(
  tx: HesperiaTransaction,
  entry: AuditEntryInput
): Promise<void> {
  await tx.insert(auditLogs).values({
    workspaceId: entry.workspaceId,
    resetEpoch: entry.resetEpoch,
    sessionId: entry.sessionId,
    actorId: entry.actorId,
    correlationId: entry.correlationId,
    eventCategory: entry.eventCategory,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    beforeState: entry.beforeState,
    afterState: entry.afterState,
    outcome: entry.outcome,
    reason: entry.reason,
    qaInjectedFault: entry.qaInjectedFault,
    simulatedAt: entry.simulatedAt,
  });
}

/**
 * Persists audit records outside the business transaction so REJECTED and
 * FAILED attempts durably survive business transaction rollbacks.
 */
export async function recordAuditIndependent(
  entry: AuditEntryInput,
  db: HesperiaDb = getDb()
): Promise<void> {
  await db.insert(auditLogs).values({
    workspaceId: entry.workspaceId,
    resetEpoch: entry.resetEpoch,
    sessionId: entry.sessionId,
    actorId: entry.actorId,
    correlationId: entry.correlationId,
    eventCategory: entry.eventCategory,
    action: entry.action,
    entityType: entry.entityType,
    entityId: entry.entityId,
    beforeState: entry.beforeState,
    afterState: entry.afterState,
    outcome: entry.outcome,
    reason: entry.reason,
    qaInjectedFault: entry.qaInjectedFault,
    simulatedAt: entry.simulatedAt,
  });
}