import { z } from "zod";
import { allocateScheduleFromTrade } from "@/application/workflows/slice3-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createScheduleSchema = z.object({
  tradeId: z.uuid(),
  sourceEntityType: z.enum(["OIL_TANK", "GAS_STREAM", "POWER_UNIT"]),
  sourceEntityId: z.uuid(),
  scheduledQuantity: z.string().trim().min(1),
  expectedTradeVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/schedules",
    action: "SCHEDULE_ALLOCATE",
    entityType: "schedule",
    requiredPermission: "schedule:write",
    inputSchema: createScheduleSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await allocateScheduleFromTrade({ tx, ctx, input });

      return {
        status: 201,
        data: outcome,
        audit: {
          action: "SCHEDULE_ALLOCATE",
          entityType: "schedule",
          entityId: outcome.schedule.id,
          beforeState: null,
          afterState: {
            scheduleNumber: outcome.schedule.scheduleNumber,
            tradeId: outcome.trade.id,
            scheduledQuantity: outcome.schedule.scheduledQuantity,
            sourceEntityType: outcome.schedule.sourceEntityType,
          },
        },
      };
    },
  });
}