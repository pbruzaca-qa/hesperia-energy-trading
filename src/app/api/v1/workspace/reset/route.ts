import { z } from "zod";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";
import { resetWorkspaceOperationalData } from "@/platform/seed/workspace-baseline";

export const dynamic = "force-dynamic";

const resetWorkspaceSchema = z.object({
  reason: z.string().trim().min(3).max(200).optional(),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, true);

  return executeCommand({
    request,
    route: "/api/v1/workspace/reset",
    action: "WORKSPACE_RESET",
    entityType: "workspace",
    requiredPermission: "workspace:reset",
    inputSchema: resetWorkspaceSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const nextResetEpoch = ctx.workspace.resetEpoch + 1;
      const nextSimulatedNow = new Date("2026-12-01T12:00:00.000Z");

      const summary = await resetWorkspaceOperationalData(tx, {
        workspaceId: ctx.workspace.id,
        nextResetEpoch,
        nextSimulatedNow,
      });

      return {
        status: 200,
        data: {
          workspaceId: ctx.workspace.id,
          previousResetEpoch: ctx.workspace.resetEpoch,
          resetEpoch: nextResetEpoch,
          simulatedNow: nextSimulatedNow.toISOString(),
          summary,
        },
        audit: {
          action: "WORKSPACE_RESET",
          entityType: "workspace",
          entityId: ctx.workspace.id,
          beforeState: { resetEpoch: ctx.workspace.resetEpoch },
          afterState: {
            resetEpoch: nextResetEpoch,
            reason: input.reason ?? "Operator-triggered baseline restoration",
          },
        },
      };
    },
  });
}