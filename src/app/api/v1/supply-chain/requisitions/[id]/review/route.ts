import { z } from "zod";
import { reviewPurchaseRequisition } from "@/application/workflows/slice5-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const reviewPrSchema = z.object({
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
    route: `/api/v1/supply-chain/requisitions/${id}/review`,
    action: "SUPPLY_CHAIN_PR_REVIEW",
    entityType: "purchase_requisition",
    requiredPermission: "supply_chain:pr_approve",
    inputSchema: reviewPrSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Purchase requisition was not found in the active workspace.",
        });
      }

      const { before, after } = await reviewPurchaseRequisition({
        tx,
        ctx,
        requisitionId: id,
        input,
      });

      return {
        status: 200,
        data: { requisition: after },
        audit: {
          action: `SUPPLY_CHAIN_PR_${input.decision}`,
          entityType: "purchase_requisition",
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