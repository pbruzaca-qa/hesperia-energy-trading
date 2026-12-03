import { z } from "zod";
import { recordTelemetryAndEvaluateAlarm } from "@/application/workflows/slice1-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const telemetryInputSchema = z.object({
  telemetryPointId: z.uuid(),
  value: z.string().trim().nullable(),
  unit: z.string().trim().min(1).max(32),
  quality: z.enum(["NORMAL", "ABNORMAL", "ABSENT", "DEGRADED", "INVALID"]),
  sourceRef: z.string().trim().min(1).max(100),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/telemetry",
    action: "TELEMETRY_READING_RECORD",
    entityType: "telemetry_reading",
    requiredPermission: "telemetry:write",
    inputSchema: telemetryInputSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await recordTelemetryAndEvaluateAlarm({
        tx,
        ctx,
        input,
      });

      return {
        status: 201,
        data: outcome,
        audit: {
          action: "TELEMETRY_READING_RECORD",
          entityType: "telemetry_reading",
          entityId: outcome.reading.id,
          beforeState: null,
          afterState: {
            telemetryPointId: outcome.reading.telemetryPointId,
            value: outcome.reading.value,
            unit: outcome.reading.unit,
            quality: outcome.reading.quality,
            alarmId: outcome.alarm?.id ?? null,
            alarmState: outcome.alarm?.state ?? null,
          },
        },
      };
    },
  });
}