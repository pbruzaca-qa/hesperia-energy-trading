import { createHmac, randomBytes, randomUUID } from "node:crypto";
import { and, eq } from "drizzle-orm";
import type { HesperiaDb } from "@/db";
import {
  actors,
  rolePermissions,
  roles,
  sessions,
  workspaces,
} from "@/db/schema";
import { recordAuditInTx } from "@/platform/audit/audit-service";
import { HesperiaAppError } from "@/platform/http/envelope";
import {
  seedWorkspaceBaseline,
  type SeededWorkspaceSummary,
} from "@/platform/seed/workspace-baseline";

export const SESSION_COOKIE_NAME = "hesperia_session";
export const SESSION_TTL_HOURS = 24;
export const MIN_SESSION_SECRET_LENGTH = 32;

export type AuthenticatedContext = {
  session: {
    id: string;
    workspaceId: string;
    activeActorId: string;
    isQaAutomation: boolean;
    expiresAt: Date;
  };
  workspace: {
    id: string;
    visitorKey: string;
    resetEpoch: number;
    simulatedNow: Date;
    exploratoryModeEnabled: boolean;
    exploratorySeed: string | null;
    version: number;
  };
  actor: {
    id: string;
    employeeCode: string;
    displayName: string;
    jobTitle: string;
    departmentId: string;
    roleId: string;
  };
  role: {
    id: string;
    code: string;
    name: string;
    approvalLimitMinor: number;
    maxCriticalityLevel: number;
  };
  permissions: Set<string>;
};

export function validateSessionSecret(
  rawSecret: string | undefined = process.env.SESSION_SECRET
): string {
  const secret = rawSecret?.trim();
  if (!secret || secret.length < MIN_SESSION_SECRET_LENGTH) {
    throw new Error(
      `SESSION_SECRET environment variable must be configured with at least ${MIN_SESSION_SECRET_LENGTH} characters.`
    );
  }
  return secret;
}

function getSessionSecret(): string {
  return validateSessionSecret(process.env.SESSION_SECRET);
}

export function isQaAutomationTokenAllowed(): boolean {
  return (
    process.env.QA_AUTOMATION_TOKEN_ENABLED === "true" &&
    process.env.NODE_ENV !== "production"
  );
}

export function generateRawSessionToken(): string {
  return randomBytes(32).toString("hex");
}

export function hashSessionToken(rawToken: string): string {
  return createHmac("sha256", getSessionSecret())
    .update(rawToken)
    .digest("hex");
}

export function buildSessionCookieHeader(rawToken: string): string {
  const maxAge = SESSION_TTL_HOURS * 3600;
  const secureAttr = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secureAttr}`;
}

function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) {
    return null;
  }
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    const eqIndex = trimmed.indexOf("=");
    if (eqIndex <= 0) {
      continue;
    }
    const key = trimmed.slice(0, eqIndex).trim();
    if (key === name) {
      const value = trimmed.slice(eqIndex + 1).trim();
      return decodeURIComponent(value);
    }
  }
  return null;
}

export function extractSessionTokenFromRequest(request: Request): {
  token: string;
  source: "cookie" | "qa_header";
} | null {
  if (isQaAutomationTokenAllowed()) {
    const qaHeader = request.headers.get("X-Hesperia-QA-Token")?.trim();
    if (qaHeader) {
      return { token: qaHeader, source: "qa_header" };
    }
    const authHeader = request.headers.get("Authorization")?.trim();
    if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
      const bearer = authHeader.slice(7).trim();
      if (bearer) {
        return { token: bearer, source: "qa_header" };
      }
    }
  }

  const cookieToken = parseCookieValue(
    request.headers.get("Cookie"),
    SESSION_COOKIE_NAME
  );
  if (cookieToken) {
    return { token: cookieToken, source: "cookie" };
  }

  return null;
}

export async function resolveAuthenticatedSession(
  db: HesperiaDb,
  request: Request
): Promise<AuthenticatedContext> {
  const extracted = extractSessionTokenFromRequest(request);
  if (!extracted) {
    throw new HesperiaAppError({
      status: 401,
      code: "UNAUTHENTICATED",
      message: "Authentication required. Bootstrap a workspace session first.",
    });
  }

  const tokenHash = hashSessionToken(extracted.token);

  const [sessionRow] = await db
    .select()
    .from(sessions)
    .where(eq(sessions.tokenHash, tokenHash))
    .limit(1);

  if (!sessionRow) {
    throw new HesperiaAppError({
      status: 401,
      code: "INVALID_SESSION",
      message: "Session token is invalid or unrecognized.",
    });
  }

  if (sessionRow.expiresAt.getTime() <= Date.now()) {
    throw new HesperiaAppError({
      status: 401,
      code: "INVALID_SESSION",
      message: "Session has expired. Please bootstrap a new session.",
    });
  }

  const [workspaceRow] = await db
    .select()
    .from(workspaces)
    .where(eq(workspaces.id, sessionRow.workspaceId))
    .limit(1);

  if (!workspaceRow) {
    throw new HesperiaAppError({
      status: 401,
      code: "INVALID_SESSION",
      message: "Associated workspace was not found.",
    });
  }

  const [actorRow] = await db
    .select()
    .from(actors)
    .where(
      and(
        eq(actors.workspaceId, sessionRow.workspaceId),
        eq(actors.id, sessionRow.activeActorId),
        eq(actors.isActive, true)
      )
    )
    .limit(1);

  if (!actorRow) {
    throw new HesperiaAppError({
      status: 401,
      code: "INVALID_SESSION",
      message: "Active actor for session is unavailable.",
    });
  }

  const [roleRow] = await db
    .select()
    .from(roles)
    .where(
      and(
        eq(roles.workspaceId, sessionRow.workspaceId),
        eq(roles.id, actorRow.roleId)
      )
    )
    .limit(1);

  if (!roleRow) {
    throw new HesperiaAppError({
      status: 401,
      code: "INVALID_SESSION",
      message: "Role definition for active actor is missing.",
    });
  }

  const permissionRows = await db
    .select({ permissionCode: rolePermissions.permissionCode })
    .from(rolePermissions)
    .where(
      and(
        eq(rolePermissions.workspaceId, sessionRow.workspaceId),
        eq(rolePermissions.roleId, roleRow.id)
      )
    );

  await db
    .update(sessions)
    .set({ lastSeenAt: new Date() })
    .where(eq(sessions.id, sessionRow.id));

  return {
    session: {
      id: sessionRow.id,
      workspaceId: sessionRow.workspaceId,
      activeActorId: sessionRow.activeActorId,
      isQaAutomation: sessionRow.isQaAutomation,
      expiresAt: sessionRow.expiresAt,
    },
    workspace: {
      id: workspaceRow.id,
      visitorKey: workspaceRow.visitorKey,
      resetEpoch: workspaceRow.resetEpoch,
      simulatedNow: workspaceRow.simulatedNow,
      exploratoryModeEnabled: workspaceRow.exploratoryModeEnabled,
      exploratorySeed: workspaceRow.exploratorySeed,
      version: workspaceRow.version,
    },
    actor: {
      id: actorRow.id,
      employeeCode: actorRow.employeeCode,
      displayName: actorRow.displayName,
      jobTitle: actorRow.jobTitle,
      departmentId: actorRow.departmentId,
      roleId: actorRow.roleId,
    },
    role: {
      id: roleRow.id,
      code: roleRow.code,
      name: roleRow.name,
      approvalLimitMinor: roleRow.approvalLimitMinor,
      maxCriticalityLevel: roleRow.maxCriticalityLevel,
    },
    permissions: new Set(permissionRows.map((p) => p.permissionCode)),
  };
}

export async function bootstrapVisitorWorkspaceSession(
  db: HesperiaDb,
  params?: {
    visitorKey?: string;
    isQaAutomation?: boolean;
    simulatedNow?: Date;
    correlationId?: string;
  }
): Promise<{
  rawToken: string;
  workspaceId: string;
  sessionId: string;
  resetEpoch: number;
  simulatedNow: Date;
  summary: SeededWorkspaceSummary;
}> {
  const isQaAutomation = Boolean(params?.isQaAutomation);
  if (isQaAutomation && !isQaAutomationTokenAllowed()) {
    throw new HesperiaAppError({
      status: 403,
      code: "FORBIDDEN_RBAC",
      message: "QA automation session provisioning is disabled in this environment.",
    });
  }

  const simulatedNow =
    params?.simulatedNow ?? new Date("2026-12-01T12:00:00.000Z");
  const visitorKey = params?.visitorKey ?? randomUUID();
  const correlationId = params?.correlationId ?? randomUUID();
  const rawToken = generateRawSessionToken();
  const tokenHash = hashSessionToken(rawToken);
  const expiresAt = new Date(Date.now() + SESSION_TTL_HOURS * 3600 * 1000);

  return db.transaction(async (tx) => {
    const [workspace] = await tx
      .insert(workspaces)
      .values({
        visitorKey,
        resetEpoch: 1,
        simulatedNow,
      })
      .returning();

    if (!workspace) {
      throw new Error("Failed to create isolated workspace.");
    }

    const summary = await seedWorkspaceBaseline(tx, {
      workspaceId: workspace.id,
      simulatedNow,
    });

    const [session] = await tx
      .insert(sessions)
      .values({
        workspaceId: workspace.id,
        activeActorId: summary.defaultActorId,
        tokenHash,
        isQaAutomation,
        expiresAt,
      })
      .returning();

    if (!session) {
      throw new Error("Failed to create server session.");
    }

    await recordAuditInTx(tx, {
      workspaceId: workspace.id,
      resetEpoch: workspace.resetEpoch,
      sessionId: session.id,
      actorId: summary.defaultActorId,
      correlationId,
      eventCategory: "BUSINESS",
      action: "WORKSPACE_SESSION_BOOTSTRAP",
      entityType: "workspace",
      entityId: workspace.id,
      beforeState: null,
      afterState: {
        resetEpoch: workspace.resetEpoch,
        baselineReadingCount: summary.baselineReadingCount,
        oilProductionUnitId: summary.oilProductionUnitId,
      },
      outcome: "SUCCESS",
      reason: null,
      qaInjectedFault: false,
      simulatedAt: workspace.simulatedNow,
    });

    return {
      rawToken,
      workspaceId: workspace.id,
      sessionId: session.id,
      resetEpoch: workspace.resetEpoch,
      simulatedNow: workspace.simulatedNow,
      summary,
    };
  });
}