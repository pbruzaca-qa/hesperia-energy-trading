import { z } from "zod";
import { receivePurchaseOrderGoods } from "@/application/workflows/slice5-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const receiveGoodsSchema = z.object({
  receivedQuantity: z.string().trim().min(1),
  logisticsTrackingRef: z.string().trim().min(3).max(120),
  logisticsStatus: z.enum(["IN_TRANSIT", "DELIVERED_TO_SITE", "INSPECTED"]),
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
    route: `/api/v1/supply-chain/purchase-orders/${id}/receive`,
    action: "SUPPLY_CHAIN_GOODS_RECEIVE",
    entityType: "goods_receipt",
    requiredPermission: "supply_chain:receive",
    inputSchema: receiveGoodsSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Purchase order was not found in the active workspace.",
        });
      }

      const outcome = await receivePurchaseOrderGoods({
        tx,
        ctx,
        purchaseOrderId: id,
        input,
      });

      return {
        status: 201,
        data: {
          purchaseOrder: outcome.purchaseOrder,
          receipt: outcome.receipt,
          sparePart: outcome.sparePart,
        },
        audit: {
          action: "SUPPLY_CHAIN_GOODS_RECEIVE",
          entityType: "goods_receipt",
          entityId: outcome.receipt.id,
          beforeState: {
            poStatus: outcome.before.status,
            receivedQuantity: outcome.before.receivedQuantity,
          },
          afterState: {
            poStatus: outcome.purchaseOrder.status,
            receivedQuantity: outcome.purchaseOrder.receivedQuantity,
            sparePartStock: outcome.sparePart.stockQuantity,
          },
        },
      };
    },
  });
}