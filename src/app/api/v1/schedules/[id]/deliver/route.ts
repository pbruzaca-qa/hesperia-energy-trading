import { z } from "zod";
import { deliverSchedule } from "@/application/workflows/slice3-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const deliverScheduleSchema = z.object({
  deliveredQuantity: z.string().trim().min(1),
  expectedVersion: z.number().int().min(1),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: `/api/v1/schedules/${id}/deliver`,
    action: "SCHEDULE_DELIVER",
    entityType: "schedule",
    requiredPermission: "trade:deliver",
    inputSchema: deliverScheduleSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Schedule was not found in the active workspace.",
        });
      }

      const outcome = await deliverSchedule({
        tx,
        ctx,
        scheduleId: id,
        input,
      });

      return {
        status: 200,
        data: {
          schedule: outcome.schedule,
          trade: outcome.trade,
        },
        audit: {
          action: "SCHEDULE_DELIVER",
          entityType: "schedule",
          entityId: outcome.schedule.id,
          beforeState: {
            status: outcome.before.status,
            version: outcome.before.version,
          },
          afterState: {
            status: outcome.schedule.status,
            deliveredQuantity: outcome.schedule.deliveredQuantity,
            deviationQuantity: outcome.schedule.deviationQuantity,
            version: outcome.schedule.version,
          },
        },
      };
    },
  });
}