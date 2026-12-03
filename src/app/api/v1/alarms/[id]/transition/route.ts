import { z } from "zod";
import { transitionScadaAlarm } from "@/application/workflows/slice1-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const alarmTransitionSchema = z.object({
  action: z.enum(["ACKNOWLEDGE", "CLEAR"]),
  expectedVersion: z.number().int().min(1),
  note: z.string().trim().max(300).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: `/api/v1/alarms/${id}/transition`,
    action: "SCADA_ALARM_TRANSITION",
    entityType: "alarm",
    inputSchema: alarmTransitionSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "SCADA alarm was not found in the active workspace.",
        });
      }

      const { before, after } = await transitionScadaAlarm({
        tx,
        ctx,
        alarmId: id,
        input,
      });

      return {
        status: 200,
        data: { alarm: after },
        audit: {
          action: `SCADA_ALARM_${input.action}`,
          entityType: "alarm",
          entityId: after.id,
          beforeState: { state: before.state, version: before.version },
          afterState: { state: after.state, version: after.version },
        },
      };
    },
  });
}