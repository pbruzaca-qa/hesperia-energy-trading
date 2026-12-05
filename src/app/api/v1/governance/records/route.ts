import { z } from "zod";
import {
  addDocumentVersion,
  recordHseIncident,
  recordRiskAssessment,
} from "@/application/workflows/slice5-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const governanceRecordSchema = z.discriminatedUnion("recordKind", [
  z.object({
    recordKind: z.literal("RISK"),
    facilityId: z.uuid(),
    code: z.string().trim().min(3).max(64),
    title: z.string().trim().min(3).max(160),
    category: z.string().trim().min(3).max(80),
    likelihoodScore: z.number().int().min(1).max(5),
    impactScore: z.number().int().min(1).max(5),
    mitigationPlan: z.string().trim().min(5).max(1000),
  }),
  z.object({
    recordKind: z.literal("HSE"),
    facilityId: z.uuid(),
    assetId: z.uuid().nullable().optional(),
    severity: z.enum(["LOW", "MEDIUM", "HIGH", "CRITICAL"]),
    category: z.string().trim().min(3).max(80),
    description: z.string().trim().min(5).max(1000),
  }),
  z.object({
    recordKind: z.literal("DOCUMENT_VERSION"),
    documentId: z.uuid(),
    contentSummary: z.string().trim().min(3).max(1000),
    expectedVersion: z.number().int().min(1),
  }),
]);

type GovernanceInput = z.infer<typeof governanceRecordSchema>;

type GovernanceRecordOutput =
  | {
      recordKind: "RISK";
      risk: Awaited<ReturnType<typeof recordRiskAssessment>>;
    }
  | {
      recordKind: "HSE";
      incident: Awaited<ReturnType<typeof recordHseIncident>>;
    }
  | {
      recordKind: "DOCUMENT_VERSION";
      document: Awaited<ReturnType<typeof addDocumentVersion>>["document"];
      versionRow: Awaited<ReturnType<typeof addDocumentVersion>>["versionRow"];
    };

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand<GovernanceInput, GovernanceRecordOutput>({
    request,
    route: "/api/v1/governance/records",
    action: "GOVERNANCE_RECORD_WRITE",
    entityType: "governance_record",
    requiredPermission: "governance:write",
    inputSchema: governanceRecordSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (input.recordKind === "RISK") {
        const risk = await recordRiskAssessment({ tx, ctx, input });
        return {
          status: 201,
          data: { recordKind: "RISK", risk },
          audit: {
            action: "GOVERNANCE_RISK_CREATE",
            entityType: "risk_assessment",
            entityId: risk.id,
            beforeState: null,
            afterState: { code: risk.code, riskScore: risk.riskScore },
          },
        };
      }

      if (input.recordKind === "HSE") {
        const incident = await recordHseIncident({ tx, ctx, input });
        return {
          status: 201,
          data: { recordKind: "HSE", incident },
          audit: {
            action: "GOVERNANCE_HSE_REPORT",
            entityType: "hse_incident",
            entityId: incident.id,
            beforeState: null,
            afterState: {
              incidentNumber: incident.incidentNumber,
              severity: incident.severity,
            },
          },
        };
      }

      const outcome = await addDocumentVersion({ tx, ctx, input });
      return {
        status: 201,
        data: {
          recordKind: "DOCUMENT_VERSION",
          document: outcome.document,
          versionRow: outcome.versionRow,
        },
        audit: {
          action: "GOVERNANCE_DOCUMENT_VERSION",
          entityType: "document",
          entityId: outcome.document.id,
          beforeState: {
            currentVersion: outcome.before.currentVersion,
            version: outcome.before.version,
          },
          afterState: {
            currentVersion: outcome.document.currentVersion,
            checksumSha256: outcome.versionRow.checksumSha256,
            version: outcome.document.version,
          },
        },
      };
    },
  });
}