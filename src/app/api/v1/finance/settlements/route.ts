import { z } from "zod";
import { createAndFinalizeSettlement } from "@/application/workflows/slice4-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const settlementSchema = z.object({
  scheduleId: z.uuid(),
  adjustmentMinor: z.number().int().optional(),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/finance/settlements",
    action: "FINANCE_SETTLEMENT_FINALIZE",
    entityType: "settlement",
    requiredPermission: "finance:settle",
    inputSchema: settlementSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const settlement = await createAndFinalizeSettlement({ tx, ctx, input });

      return {
        status: 201,
        data: { settlement },
        audit: {
          action: "FINANCE_SETTLEMENT_FINALIZE",
          entityType: "settlement",
          entityId: settlement.id,
          beforeState: null,
          afterState: {
            settlementNumber: settlement.settlementNumber,
            netAmountMinor: settlement.netAmountMinor,
            currency: settlement.currency,
            status: settlement.status,
          },
        },
      };
    },
  });
}