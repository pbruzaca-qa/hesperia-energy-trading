import { z } from "zod";
import { reviewCorrectiveWorkOrder } from "@/application/workflows/slice1-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const reviewWorkOrderSchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  expectedVersion: z.number().int().min(1),
  rejectionReason: z.string().trim().max(500).optional(),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: `/api/v1/work-orders/${id}/review`,
    action: "WORK_ORDER_REVIEW",
    entityType: "work_order",
    inputSchema: reviewWorkOrderSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Work order was not found in the active workspace.",
        });
      }

      const { before, after } = await reviewCorrectiveWorkOrder({
        tx,
        ctx,
        workOrderId: id,
        input,
      });

      return {
        status: 200,
        data: { workOrder: after },
        audit: {
          action: `WORK_ORDER_${input.decision}`,
          entityType: "work_order",
          entityId: after.id,
          beforeState: { status: before.status, version: before.version },
          afterState: {
            status: after.status,
            approverActorId: after.approverActorId,
            version: after.version,
          },
        },
      };
    },
  });
}
