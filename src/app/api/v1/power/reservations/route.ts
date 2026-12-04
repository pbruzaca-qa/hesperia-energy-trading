import { z } from "zod";
import { createPowerReservation } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const powerReservationSchema = z.object({
  powerUnitId: z.uuid(),
  referenceCode: z.string().trim().min(3).max(64),
  reservedMw: z.string().trim().min(1),
  reservedMwh: z.string().trim().min(1),
  windowStart: z.iso.datetime({ offset: true }),
  windowEnd: z.iso.datetime({ offset: true }),
  expectedVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/power/reservations",
    action: "POWER_RESERVATION_CREATE",
    entityType: "power_capacity_reservation",
    requiredPermission: "power:write",
    inputSchema: powerReservationSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await createPowerReservation({ tx, ctx, input });

      return {
        status: 201,
        data: outcome,
        audit: {
          action: "POWER_RESERVATION_CREATE",
          entityType: "power_capacity_reservation",
          entityId: outcome.reservation.id,
          beforeState: null,
          afterState: {
            referenceCode: outcome.reservation.referenceCode,
            reservedMw: outcome.reservation.reservedMw,
            reservedMwh: outcome.reservation.reservedMwh,
            peakConcurrentMwAfter: outcome.peakConcurrentMwAfter,
          },
        },
      };
    },
  });
}