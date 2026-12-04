import { z } from "zod";
import { createTrade } from "@/application/workflows/slice3-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createTradeSchema = z.object({
  contractId: z.uuid(),
  quantity: z.string().trim().min(1),
  deliveryWindowStart: z.iso.datetime({ offset: true }),
  deliveryWindowEnd: z.iso.datetime({ offset: true }),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/trading/trades",
    action: "TRADE_CREATE",
    entityType: "trade",
    requiredPermission: "trade:create",
    inputSchema: createTradeSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const trade = await createTrade({ tx, ctx, input });

      return {
        status: 201,
        data: { trade },
        audit: {
          action: "TRADE_CREATE",
          entityType: "trade",
          entityId: trade.id,
          beforeState: null,
          afterState: {
            tradeNumber: trade.tradeNumber,
            commodity: trade.commodity,
            unitPriceMinor: trade.unitPriceMinor,
            notionalMinor: trade.notionalMinor,
            status: trade.status,
          },
        },
      };
    },
  });
}
