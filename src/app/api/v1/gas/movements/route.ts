import { z } from "zod";
import { recordGasMovement } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const gasMovementSchema = z.object({
  gasStreamId: z.uuid(),
  movementType: z.enum(["PRODUCTION", "RECEIPT", "DELIVERY", "ADJUSTMENT"]),
  adjustmentDirection: z.enum(["INCREASE", "DECREASE"]).optional(),
  volumeSm3: z.string().trim().min(1),
  pcsHhvMjPerSm3: z.string().trim().min(1).optional(),
  composition: z.record(z.string(), z.number()).optional(),
  sourceRef: z.string().trim().min(2).max(120),
  expectedVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/gas/movements",
    action: "GAS_MOVEMENT_RECORD",
    entityType: "gas_movement",
    requiredPermission: "gas:write",
    inputSchema: gasMovementSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await recordGasMovement({ tx, ctx, input });

      return {
        status: 201,
        data: {
          stream: outcome.stream,
          movement: outcome.movement,
        },
        audit: {
          action: "GAS_MOVEMENT_RECORD",
          entityType: "gas_stream",
          entityId: outcome.stream.id,
          beforeState: {
            physicalVolumeSm3: outcome.before.physicalVolumeSm3,
            version: outcome.before.version,
          },
          afterState: {
            physicalVolumeSm3: outcome.stream.physicalVolumeSm3,
            energyMmbtu: outcome.movement.energyMmbtu,
            pcsHhvMjPerSm3: outcome.movement.pcsHhvMjPerSm3,
            version: outcome.stream.version,
          },
        },
      };
    },
  });
}