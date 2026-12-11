import { readWorkspaceSnapshot } from "@/application/workflows/slice1-workflows";
import { executeQuery } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return executeQuery({
    request,
    route: "/api/v1/workspace",
    action: "WORKSPACE_READ",
    entityType: "workspace",
    requiredPermission: "workspace:read",
    handler: async ({ db, ctx, qaEval }) => {
      return readWorkspaceSnapshot(db, ctx, {
        simulateStaleBalance: qaEval.shouldSimulateStaleBalance,
      });
    },
  });
}
