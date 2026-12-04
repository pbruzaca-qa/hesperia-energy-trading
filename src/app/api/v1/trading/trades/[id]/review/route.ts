import { z } from "zod";
import { reviewTrade } from "@/application/workflows/slice3-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const reviewTradeSchema = z.object({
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
    route: `/api/v1/trading/trades/${id}/review`,
    action: "TRADE_REVIEW",
    entityType: "trade",
    inputSchema: reviewTradeSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Trade was not found in the active workspace.",
        });
      }

      const { before, after } = await reviewTrade({
        tx,
        ctx,
        tradeId: id,
        input,
      });

      return {
        status: 200,
        data: { trade: after },
        audit: {
          action: `TRADE_${input.decision}`,
          entityType: "trade",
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