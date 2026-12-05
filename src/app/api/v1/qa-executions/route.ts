import { z } from "zod";
import { recordQaExecution } from "@/application/workflows/slice5-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const qaExecutionSchema = z.object({
  scenario: z.string().trim().min(3).max(160),
  executionMode: z.string().trim().min(2).max(60),
  step: z.string().trim().min(2).max(120),
  outcome: z.string().trim().min(2).max(60),
  defectType: z.string().trim().max(80).nullable().optional(),
  severity: z.string().trim().max(40).nullable().optional(),
  oracleResult: z.string().trim().max(500).nullable().optional(),
  evidence: z.record(z.string(), z.unknown()).nullable().optional(),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/qa-executions",
    action: "QA_EXECUTION_RECORD",
    entityType: "qa_execution",
    requiredPermission: "qa_exec:write",
    inputSchema: qaExecutionSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const qaExecution = await recordQaExecution({ tx, ctx, input });

      return {
        status: 201,
        data: { qaExecution },
        audit: {
          action: "QA_EXECUTION_RECORD",
          entityType: "qa_execution",
          entityId: qaExecution.id,
          beforeState: null,
          afterState: {
            scenario: qaExecution.scenario,
            executionMode: qaExecution.executionMode,
            outcome: qaExecution.outcome,
          },
          eventCategory: "TECHNICAL",
        },
      };
    },
  });
}