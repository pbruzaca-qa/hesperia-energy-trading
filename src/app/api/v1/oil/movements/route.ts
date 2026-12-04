import { z } from "zod";
import { recordOilMovement } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const oilMovementSchema = z.object({
  oilTankId: z.uuid(),
  movementType: z.enum(["RECEIPT", "PRODUCTION", "DELIVERY", "ADJUSTMENT"]),
  adjustmentDirection: z.enum(["INCREASE", "DECREASE"]).optional(),
  observedVolume: z.string().trim().min(1),
  observedUnit: z.enum(["bbl", "m3"]),
  observedTempC: z.string().trim().min(1),
  apiGravity: z.string().trim().min(1).optional(),
  sourceRef: z.string().trim().min(2).max(120),
  expectedVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/oil/movements",
    action: "OIL_MOVEMENT_RECORD",
    entityType: "oil_movement",
    requiredPermission: "oil:write",
    inputSchema: oilMovementSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await recordOilMovement({ tx, ctx, input });

      return {
        status: 201,
        data: {
          tank: outcome.tank,
          movement: outcome.movement,
        },
        audit: {
          action: "OIL_MOVEMENT_RECORD",
          entityType: "oil_tank",
          entityId: outcome.tank.id,
          beforeState: {
            physicalVolumeBbl: outcome.before.physicalVolumeBbl,
            version: outcome.before.version,
          },
          afterState: {
            physicalVolumeBbl: outcome.tank.physicalVolumeBbl,
            movementType: outcome.movement.movementType,
            vcfFactor: outcome.movement.vcfFactor,
            version: outcome.tank.version,
          },
        },
      };
    },
  });
}