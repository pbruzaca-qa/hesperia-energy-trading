import { z } from "zod";
import { approveAndIssueInvoice } from "@/application/workflows/slice4-workflows";
import { HesperiaAppError } from "@/platform/http/envelope";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const uuidParamSchema = z.uuid();

const issueInvoiceSchema = z.object({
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
    route: `/api/v1/finance/invoices/${id}/issue`,
    action: "FINANCE_INVOICE_ISSUE",
    entityType: "invoice",
    requiredPermission: "invoice:approve",
    inputSchema: issueInvoiceSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      if (!uuidParamSchema.safeParse(id).success) {
        throw new HesperiaAppError({
          status: 404,
          code: "NOT_FOUND",
          message: "Invoice was not found in the active workspace.",
        });
      }

      const outcome = await approveAndIssueInvoice({
        tx,
        ctx,
        invoiceId: id,
        input,
      });

      return {
        status: 200,
        data: {
          invoice: outcome.invoice,
          journalEntry: outcome.journal.entry,
          journalLines: outcome.journal.lines,
        },
        audit: {
          action: "FINANCE_INVOICE_ISSUE",
          entityType: "invoice",
          entityId: outcome.invoice.id,
          beforeState: {
            status: outcome.before.status,
            version: outcome.before.version,
          },
          afterState: {
            status: outcome.invoice.status,
            journalEntryNumber: outcome.journal.entry.entryNumber,
            version: outcome.invoice.version,
          },
        },
      };
    },
  });
}