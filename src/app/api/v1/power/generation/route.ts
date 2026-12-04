import { z } from "zod";
import { recordPowerGeneration } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const powerGenerationSchema = z.object({
  powerUnitId: z.uuid(),
  periodStart: z.iso.datetime({ offset: true }),
  periodEnd: z.iso.datetime({ offset: true }),
  operatingHours: z.string().trim().min(1),
  energyGeneratedMwh: z.string().trim().min(1),
  thermalInputMwh: z.string().trim().min(1).nullable().optional(),
  expectedVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/power/generation",
    action: "POWER_GENERATION_RECORD",
    entityType: "power_generation_record",
    requiredPermission: "power:write",
    inputSchema: powerGenerationSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await recordPowerGeneration({ tx, ctx, input });

      return {
        status: 201,
        data: {
          powerUnit: outcome.powerUnit,
          record: outcome.record,
          metrics: outcome.metrics,
        },
        audit: {
          action: "POWER_GENERATION_RECORD",
          entityType: "power_unit",
          entityId: outcome.powerUnit.id,
          beforeState: {
            currentOutputMw: outcome.before.currentOutputMw,
            version: outcome.before.version,
          },
          afterState: {
            currentOutputMw: outcome.powerUnit.currentOutputMw,
            energyGeneratedMwh: outcome.record.energyGeneratedMwh,
            metrics: outcome.metrics,
            version: outcome.powerUnit.version,
          },
        },
      };
    },
  });
}