import { z } from "zod";
import { updateMarketIndexQuote } from "@/application/workflows/slice3-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const quoteSchema = z.object({
  latestPriceMinor: z.number().int().min(1),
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
    route: `/api/v1/trading/indices/${id}/quote`,
    action: "MARKET_INDEX_QUOTE",
    entityType: "market_index",
    requiredPermission: "market:write",
    inputSchema: quoteSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Market index was not found in the active workspace.",
        });
      }

      const { before, after } = await updateMarketIndexQuote({
        tx,
        ctx,
        indexId: id,
        input,
      });

      return {
        status: 200,
        data: { marketIndex: after },
        audit: {
          action: "MARKET_INDEX_QUOTE",
          entityType: "market_index",
          entityId: after.id,
          beforeState: {
            latestPriceMinor: before.latestPriceMinor,
            version: before.version,
          },
          afterState: {
            latestPriceMinor: after.latestPriceMinor,
            version: after.version,
          },
        },
      };
    },
  });
}