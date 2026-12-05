import { z } from "zod";
import { postPayment } from "@/application/workflows/slice4-workflows";
import { executeCommand } from "@/platform/pipeline/command-pipeline";
import { readJsonBody } from "@/platform/pipeline/query-helper";

export const dynamic = "force-dynamic";

const postPaymentSchema = z.object({
  invoiceId: z.uuid(),
  amountMinor: z.number().int().min(1),
  sourceRef: z.string().trim().min(2).max(120),
  expectedInvoiceVersion: z.number().int().min(1),
});

export async function POST(request: Request) {
  const rawInput = await readJsonBody(request, false);

  return executeCommand({
    request,
    route: "/api/v1/finance/payments",
    action: "FINANCE_PAYMENT_POST",
    entityType: "payment",
    requiredPermission: "payment:post",
    inputSchema: postPaymentSchema,
    rawInput,
    handler: async ({ tx, ctx, input }) => {
      const outcome = await postPayment({ tx, ctx, input });

      return {
        status: 201,
        data: {
          payment: outcome.payment,
          invoice: outcome.invoice,
          journalEntry: outcome.journal.entry,
          journalLines: outcome.journal.lines,
        },
        audit: {
          action: "FINANCE_PAYMENT_POST",
          entityType: "payment",
          entityId: outcome.payment.id,
          beforeState: null,
          afterState: {
            paymentNumber: outcome.payment.paymentNumber,
            amountMinor: outcome.payment.amountMinor,
            invoiceStatus: outcome.invoice.status,
            journalEntryNumber: outcome.journal.entry.entryNumber,
          },
        },
      };
    },
  });
}