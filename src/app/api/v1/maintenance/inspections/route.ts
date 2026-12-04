import { z } from "zod";
import { recordAssetInspection } from "@/application/workflows/slice2-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const inspectionSchema = z.object({
  facilityId: z.uuid(),
  assetId: z.uuid(),
  rating: z.enum(["GOOD", "FAIR", "POOR", "CRITICAL"]),
  findings: z.string().trim().min(5).max(1000),
  evidenceRef: z.string().trim().max(200).nullable().optional(),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/maintenance/inspections",
    action: "ASSET_INSPECTION_RECORD",
    entityType: "inspection",
    requiredPermission: "inspection:write",
    inputSchema: inspectionSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const inspection = await recordAssetInspection({ tx, ctx, input });

      return {
        status: 201,
        data: { inspection },
        audit: {
          action: "ASSET_INSPECTION_RECORD",
          entityType: "inspection",
          entityId: inspection.id,
          beforeState: null,
          afterState: {
            assetId: inspection.assetId,
            rating: inspection.rating,
          },
        },
      };
    },
  });
}