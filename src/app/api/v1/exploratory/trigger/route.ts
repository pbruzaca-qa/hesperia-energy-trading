import { z } from "zod";
import { triggerExploratoryScenario } from "@/application/workflows/slice5-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const exploratorySchema = z.object({
  seed: z.string().trim().min(2).max(80),
  stepIndex: z.number().int().min(0).max(10_000),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/exploratory/trigger",
    action: "EXPLORATORY_SCENARIO_TRIGGER",
    entityType: "workspace",
    requiredPermission: "exploratory:trigger",
    inputSchema: exploratorySchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await triggerExploratoryScenario({ tx, ctx, input });

      return {
        status: 201,
        data: outcome,
        audit: {
          action: "EXPLORATORY_SCENARIO_TRIGGER",
          entityType: "workspace",
          entityId: ctx.workspace.id,
          beforeState: {
            exploratoryModeEnabled: ctx.workspace.exploratoryModeEnabled,
            exploratorySeed: ctx.workspace.exploratorySeed,
          },
          afterState: {
            exploratoryModeEnabled: true,
            exploratorySeed: outcome.exploratorySeed,
            anomalyType: outcome.scenario.anomalyType,
          },
        },
      };
    },
  });
}