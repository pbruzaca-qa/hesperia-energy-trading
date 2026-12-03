import { eq } from "drizzle-orm";
import { z } from "zod";
import { qaFaultConfigs } from "@/db/schema";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { executeQuery, readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const qaLabConfigSchema = z.object({
  injectHttpStatus: z
    .union([z.literal(429), z.literal(500), z.literal(504), z.null()])
    .optional(),
  targetRoutePattern: z.string().trim().max(120).nullable().optional(),
  bypassClientValidation: z.boolean().optional(),
  disableIdempotency: z.boolean().optional(),
  staleBalanceSimulation: z.boolean().optional(),
  expectedVersion: z.number().int().min(1),
});

export async function GET(request: Request) {
  return executeQuery({
    request,
    route: "/api/v1/qa-lab/config",
    action: "QA_LAB_CONFIG_READ",
    entityType: "qa_fault_config",
    requiredPermission: "workspace:read",
    handler: async ({ db, ctx }) => {
      const [config] = await db
        .select()
        .from(qaFaultConfigs)
        .where(eq(qaFaultConfigs.workspaceId, ctx.workspace.id))
        .limit(1);

      return { config: config ?? null };
    },
  });
}

export async function PUT(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/qa-lab/config",
    action: "QA_LAB_CONFIG_UPDATE",
    entityType: "qa_fault_config",
    requiredPermission: "qa_lab:configure",
    inputSchema: qaLabConfigSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const [existing] = await tx
        .select()
        .from(qaFaultConfigs)
        .where(eq(qaFaultConfigs.workspaceId, ctx.workspace.id))
        .for("update")
        .limit(1);

      if (!existing) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "QA fault configuration record not found for workspace.",
        });
      }

      if (existing.version !== input.expectedVersion) {
        throw new HesperiaAppError({
          status: 409,
          code: "VERSION_CONFLICT",
          message: `QA config version conflict. Expected ${input.expectedVersion}, actual ${existing.version}.`,
        });
      }

      const [updated] = await tx
        .update(qaFaultConfigs)
        .set({
          injectHttpStatus:
            input.injectHttpStatus !== undefined
              ? input.injectHttpStatus
              : existing.injectHttpStatus,
          targetRoutePattern:
            input.targetRoutePattern !== undefined
              ? input.targetRoutePattern
              : existing.targetRoutePattern,
          bypassClientValidation:
            input.bypassClientValidation ?? existing.bypassClientValidation,
          disableIdempotency:
            input.disableIdempotency ?? existing.disableIdempotency,
          staleBalanceSimulation:
            input.staleBalanceSimulation ?? existing.staleBalanceSimulation,
          updatedBySessionId: ctx.session.id,
          version: existing.version + 1,
          updatedAt: new Date(),
        })
        .where(eq(qaFaultConfigs.id, existing.id))
        .returning();

      return {
        status: 200,
        data: { config: updated ?? existing },
        audit: {
          action: "QA_LAB_CONFIG_UPDATE",
          entityType: "qa_fault_config",
          entityId: existing.id,
          beforeState: {
            injectHttpStatus: existing.injectHttpStatus,
            bypassClientValidation: existing.bypassClientValidation,
            disableIdempotency: existing.disableIdempotency,
            staleBalanceSimulation: existing.staleBalanceSimulation,
          },
          afterState: {
            injectHttpStatus: updated?.injectHttpStatus ?? null,
            bypassClientValidation: updated?.bypassClientValidation ?? false,
            disableIdempotency: updated?.disableIdempotency ?? false,
            staleBalanceSimulation: updated?.staleBalanceSimulation ?? false,
          },
          eventCategory: "TECHNICAL",
        },
      };
    },
  });
}