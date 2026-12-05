import { z } from "zod";
import { createInvoiceFromSettlement } from "@/application/workflows/slice4-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const createInvoiceSchema = z.object({
  settlementId: z.uuid(),
  costCenterId: z.uuid(),
  originalCurrency: z.string().trim().length(3).optional(),
  originalAmountMinor: z.number().int().min(1).optional(),
  dueAt: z.iso.datetime({ offset: true }),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/finance/invoices",
    action: "FINANCE_INVOICE_CREATE",
    entityType: "invoice",
    requiredPermission: "invoice:create",
    inputSchema: createInvoiceSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const invoice = await createInvoiceFromSettlement({ tx, ctx, input });

      return {
        status: 201,
        data: { invoice },
        audit: {
          action: "FINANCE_INVOICE_CREATE",
          entityType: "invoice",
          entityId: invoice.id,
          beforeState: null,
          afterState: {
            invoiceNumber: invoice.invoiceNumber,
            direction: invoice.direction,
            originalCurrency: invoice.originalCurrency,
            originalAmountMinor: invoice.originalAmountMinor,
            reportingAmountMinor: invoice.reportingAmountMinor,
            status: invoice.status,
          },
        },
      };
    },
  });
}