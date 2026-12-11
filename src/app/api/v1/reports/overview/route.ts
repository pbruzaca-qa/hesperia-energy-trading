import { buildWorkspaceBiReport } from "@/application/workflows/slice5-workflows";
import { executeQuery } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  return executeQuery({
    request,
    route: "/api/v1/reports/overview",
    action: "REPORTS_OVERVIEW_READ",
    entityType: "report",
    requiredPermission: "reports:read",
    handler: async ({ db, ctx, qaEval }) => {
      return buildWorkspaceBiReport(db, ctx, {
        simulateStaleBalance: qaEval.shouldSimulateStaleBalance,
      });
    },
  });
}