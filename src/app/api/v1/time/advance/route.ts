import { z } from "zod";
import { advanceSimulatedClock } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const advanceClockSchema = z.object({
  targetSimulatedNow: z.iso.datetime({ offset: true }),
  expectedVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/time/advance",
    action: "SIMULATED_CLOCK_ADVANCE",
    entityType: "workspace",
    requiredPermission: "time:advance",
    inputSchema: advanceClockSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await advanceSimulatedClock({ tx, ctx, input });

      return {
        status: 200,
        data: outcome,
        audit: {
          action: "SIMULATED_CLOCK_ADVANCE",
          entityType: "workspace",
          entityId: ctx.workspace.id,
          beforeState: { simulatedNow: outcome.previousSimulatedNow },
          afterState: {
            simulatedNow: outcome.currentSimulatedNow,
            processedEventsCount: outcome.processedEventsCount,
            generatedWorkOrdersCount: outcome.generatedWorkOrders.length,
          },
        },
      };
    },
  });
}