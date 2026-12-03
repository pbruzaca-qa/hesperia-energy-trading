import { and, desc, eq } from "drizzle-orm";
import { auditLogs } from "@/db/schema";
import { executeQuery } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return executeQuery({
    request,
    route: "/api/v1/audit-logs",
    action: "AUDIT_LOGS_READ",
    entityType: "audit_log",
    requiredPermission: "audit:read",
    handler: async ({ db, ctx }) => {
      const url = new URL(request.url);
      const epochParam = url.searchParams.get("resetEpoch");
      const limitParam = Number(url.searchParams.get("limit") ?? "50");
      const limit = Number.isFinite(limitParam)
        ? Math.min(Math.max(Math.trunc(limitParam), 1), 100)
        : 50;

      const conditions = [eq(auditLogs.workspaceId, ctx.workspace.id)];

      if (epochParam !== null && /^\d+$/.test(epochParam)) {
        conditions.push(eq(auditLogs.resetEpoch, Number(epochParam)));
      }

      const entries = await db
        .select()
        .from(auditLogs)
        .where(and(...conditions))
        .orderBy(desc(auditLogs.seq))
        .limit(limit);

      return { entries };
    },
  });
}