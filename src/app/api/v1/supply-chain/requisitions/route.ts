import { z } from "zod";
import { createPurchaseRequisition } from "@/application/workflows/slice5-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createPrSchema = z.object({
  costCenterId: z.uuid(),
  sparePartId: z.uuid(),
  quantity: z.string().trim().min(1),
  justification: z.string().trim().min(5).max(500),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/supply-chain/requisitions",
    action: "SUPPLY_CHAIN_PR_CREATE",
    entityType: "purchase_requisition",
    requiredPermission: "supply_chain:pr_create",
    inputSchema: createPrSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const requisition = await createPurchaseRequisition({ tx, ctx, input });

      return {
        status: 201,
        data: { requisition },
        audit: {
          action: "SUPPLY_CHAIN_PR_CREATE",
          entityType: "purchase_requisition",
          entityId: requisition.id,
          beforeState: null,
          afterState: {
            prNumber: requisition.prNumber,
            estimatedAmountMinor: requisition.estimatedAmountMinor,
            status: requisition.status,
          },
        },
      };
    },
  });
}