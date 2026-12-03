import { z } from "zod";
import { executeCorrectiveWorkOrder } from "@/application/workflows/slice1-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const executeWorkOrderSchema = z.object({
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
    route: `/api/v1/work-orders/${id}/execute`,
    action: "WORK_ORDER_EXECUTE",
    entityType: "work_order",
    requiredPermission: "work_order:execute",
    inputSchema: executeWorkOrderSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Work order was not found in the active workspace.",
        });
      }

      const outcome = await executeCorrectiveWorkOrder({
        tx,
        ctx,
        workOrderId: id,
        input,
      });

      return {
        status: 200,
        data: {
          workOrder: outcome.workOrder,
          availabilityEvent: outcome.availabilityEvent,
          asset: outcome.asset,
          oilUnit: outcome.oilUnit,
          effectiveReductionPct: outcome.effectiveReductionPct,
        },
        audit: {
          action: "WORK_ORDER_EXECUTE",
          entityType: "work_order",
          entityId: outcome.workOrder.id,
          beforeState: {
            status: outcome.before.status,
            version: outcome.before.version,
          },
          afterState: {
            status: outcome.workOrder.status,
            effectiveReductionPct: outcome.effectiveReductionPct,
            oilAvailableCapacityBpd:
              outcome.oilUnit?.availableCapacityBpd ?? null,
          },
        },
      };
    },
  });
}