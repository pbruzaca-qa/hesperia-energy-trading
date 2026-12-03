import { z } from "zod";
import { createCorrectiveWorkOrder } from "@/application/workflows/slice1-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createWorkOrderSchema = z.object({
  facilityId: z.uuid(),
  assetId: z.uuid(),
  alarmId: z.uuid().nullable().optional(),
  priority: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
  title: z.string().trim().min(3).max(160),
  description: z.string().trim().min(5).max(1000),
  capacityImpactPct: z.string().trim().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/work-orders",
    action: "WORK_ORDER_CREATE",
    entityType: "work_order",
    requiredPermission: "work_order:create",
    inputSchema: createWorkOrderSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const workOrder = await createCorrectiveWorkOrder({
        tx,
        ctx,
        input,
      });

      return {
        status: 201,
        data: { workOrder },
        audit: {
          action: "WORK_ORDER_CREATE",
          entityType: "work_order",
          entityId: workOrder.id,
          beforeState: null,
          afterState: {
            orderNumber: workOrder.orderNumber,
            status: workOrder.status,
            priority: workOrder.priority,
            capacityImpactPct: workOrder.capacityImpactPct,
          },
        },
      };
    },
  });
}