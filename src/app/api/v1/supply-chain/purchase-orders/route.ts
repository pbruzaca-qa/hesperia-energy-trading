import { z } from "zod";
import { createPurchaseOrder } from "@/application/workflows/slice5-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createPoSchema = z.object({
  purchaseRequisitionId: z.uuid(),
  supplierId: z.uuid(),
  quoteReference: z.string().trim().min(3).max(120),
  expectedPrVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/supply-chain/purchase-orders",
    action: "SUPPLY_CHAIN_PO_CREATE",
    entityType: "purchase_order",
    requiredPermission: "supply_chain:po_create",
    inputSchema: createPoSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await createPurchaseOrder({ tx, ctx, input });

      return {
        status: 201,
        data: outcome,
        audit: {
          action: "SUPPLY_CHAIN_PO_CREATE",
          entityType: "purchase_order",
          entityId: outcome.purchaseOrder.id,
          beforeState: null,
          afterState: {
            poNumber: outcome.purchaseOrder.poNumber,
            totalAmountMinor: outcome.purchaseOrder.totalAmountMinor,
            status: outcome.purchaseOrder.status,
          },
        },
      };
    },
  });
}