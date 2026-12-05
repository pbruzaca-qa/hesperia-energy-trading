"use client";

import { useState } from "react";

export type FxRateRow = {
  id: string;
  baseCurrency: string;
  quoteCurrency: string;
  rate: string;
  effectiveAt: string;
  version: number;
};

export type ChartAccountRow = {
  id: string;
  code: string;
  name: string;
  accountType: "ASSET" | "LIABILITY" | "EQUITY" | "REVENUE" | "EXPENSE";
  normalBalance: "DEBIT" | "CREDIT";
};

export type CostCenterRow = {
  id: string;
  code: string;
  name: string;
};

export type BudgetRow = {
  id: string;
  costCenterId: string;
  accountId: string;
  fiscalYear: number;
  currency: string;
  allocatedMinor: number;
  committedMinor: number;
  actualMinor: number;
  version: number;
};

export type SettlementRow = {
  id: string;
  settlementNumber: string;
  tradeId: string;
  scheduleId: string;
  counterpartyId: string;
  settledQuantity: string;
  unitPriceMinor: number;
  grossAmountMinor: number;
  adjustmentMinor: number;
  netAmountMinor: number;
  currency: string;
  status: "DRAFT" | "FINALIZED" | "CANCELLED";
  version: number;
};

export type InvoiceRow = {
  id: string;
  invoiceNumber: string;
  settlementId: string;
  counterpartyId: string;
  costCenterId: string;
  direction: "AR" | "AP";
  originalCurrency: string;
  originalAmountMinor: number;
  reportingCurrency: string;
  fxRateApplied: string;
  reportingAmountMinor: number;
  paidAmountMinor: number;
  dueAt: string;
  status: "DRAFT" | "ISSUED" | "PARTIALLY_PAID" | "PAID" | "CANCELLED";
  requesterActorId: string;
  approverActorId: string | null;
  version: number;
};

export type PaymentRow = {
  id: string;
  paymentNumber: string;
  invoiceId: string;
  direction: "INBOUND" | "OUTBOUND";
  currency: string;
  amountMinor: number;
  fxRateApplied: string;
  reportingAmountMinor: number;
  status: "POSTED" | "REVERSED";
  sourceRef: string;
};

export type JournalEntryRow = {
  id: string;
  entryNumber: string;
  sourceEntityType: string;
  sourceEntityId: string;
  description: string;
  reportingCurrency: string;
  simulatedAt: string;
};

export type JournalLineRow = {
  id: string;
  journalEntryId: string;
  accountId: string;
  costCenterId: string;
  debitMinor: number;
  creditMinor: number;
  originalCurrency: string;
  originalAmountMinor: number;
  fxRateApplied: string;
};

type Slice4FinancePanelProps = {
  workspace: {
    id: string;
    simulatedNow: string;
    version: number;
  };
  schedules: Array<{
    id: string;
    scheduleNumber: string;
    status: string;
    deliveredQuantity: string;
    quantityUnit: string;
  }>;
  fxRates: FxRateRow[];
  chartOfAccounts: ChartAccountRow[];
  costCenters: CostCenterRow[];
  budgets: BudgetRow[];
  settlements: SettlementRow[];
  invoices: InvoiceRow[];
  payments: PaymentRow[];
  journalEntries: JournalEntryRow[];
  journalLines: JournalLineRow[];
  busyAction: string | null;
  onExecuteCommand: (params: {
    actionName: string;
    endpoint: string;
    method: "POST" | "PUT";
    body?: unknown;
    idempotencyKey?: string;
  }) => Promise<boolean>;
};

function fmtMinor(minor: number, currency = "USD"): string {
  const decimals = currency === "JPY" ? 0 : 2;
  const divisor = currency === "JPY" ? 1 : 100;
  const val = (minor / divisor).toLocaleString("en-US", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `${currency} ${val}`;
}

export function Slice4FinancePanel(props: Slice4FinancePanelProps) {
  const [selectedScheduleId, setSelectedScheduleId] = useState("");
  const [adjustmentMinorInput, setAdjustmentMinorInput] = useState("0");

  const [selectedSettlementId, setSelectedSettlementId] = useState("");
  const [selectedCostCenterId, setSelectedCostCenterId] = useState("");
  const [invoiceCurrency, setInvoiceCurrency] = useState("USD");

  const [paymentAmountMinor, setPaymentAmountMinor] = useState("1000000");
  const [paymentSourceRef, setPaymentSourceRef] = useState("WIRE-SIM-001");

  const settleableSchedules = props.schedules.filter(
    (s) => s.status === "DELIVERED" || s.status === "PARTIAL_DEVIATION"
  );
  const activeSchedule =
    settleableSchedules.find((s) => s.id === selectedScheduleId) ??
    settleableSchedules[0] ??
    null;

  const finalizedSettlements = props.settlements.filter(
    (s) => s.status === "FINALIZED"
  );
  const activeSettlement =
    finalizedSettlements.find((s) => s.id === selectedSettlementId) ??
    finalizedSettlements[0] ??
    null;

  const activeCostCenter =
    props.costCenters.find((c) => c.id === selectedCostCenterId) ??
    props.costCenters[0] ??
    null;

  const accountMap = new Map(props.chartOfAccounts.map((a) => [a.id, a]));
  const costCenterMap = new Map(props.costCenters.map((c) => [c.id, c]));

  const totalLedgerDebit = props.journalLines.reduce(
    (acc, l) => acc + l.debitMinor,
    0
  );
  const totalLedgerCredit = props.journalLines.reduce(
    (acc, l) => acc + l.creditMinor,
    0
  );
  const ledgerBalanced = totalLedgerDebit === totalLedgerCredit;

  async function handleFinalizeSettlement(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSchedule) return;
    const adj = Number(adjustmentMinorInput);
    if (!Number.isInteger(adj)) return;

    await props.onExecuteCommand({
      actionName: "Finalize Trade Settlement",
      endpoint: "/api/v1/finance/settlements",
      method: "POST",
      body: {
        scheduleId: activeSchedule.id,
        adjustmentMinor: adj,
      },
      idempotencyKey: `sett-${activeSchedule.id}-${adj}`,
    });
  }

  async function handleCreateInvoice(e: React.FormEvent) {
    e.preventDefault();
    if (!activeSettlement || !activeCostCenter) return;
    const dueIso = new Date(
      new Date(props.workspace.simulatedNow).getTime() + 30 * 24 * 3_600_000
    ).toISOString();

    await props.onExecuteCommand({
      actionName: "Create Invoice Draft",
      endpoint: "/api/v1/finance/invoices",
      method: "POST",
      body: {
        settlementId: activeSettlement.id,
        costCenterId: activeCostCenter.id,
        originalCurrency: invoiceCurrency,
        dueAt: dueIso,
      },
      idempotencyKey: `inv-${activeSettlement.id}-${invoiceCurrency}`,
    });
  }

  async function handleIssueInvoice(inv: InvoiceRow) {
    await props.onExecuteCommand({
      actionName: "Approve & Issue Invoice",
      endpoint: `/api/v1/finance/invoices/${inv.id}/issue`,
      method: "POST",
      body: {
        expectedVersion: inv.version,
      },
      idempotencyKey: `inv-iss-${inv.id}-${inv.version}`,
    });
  }

  async function handlePostPayment(inv: InvoiceRow) {
    const remaining = inv.originalAmountMinor - inv.paidAmountMinor;
    const parsed = Number(paymentAmountMinor);
    const amountMinor =
      Number.isInteger(parsed) && parsed > 0 && parsed <= remaining
        ? parsed
        : remaining;

    await props.onExecuteCommand({
      actionName: "Post Invoice Payment",
      endpoint: "/api/v1/finance/payments",
      method: "POST",
      body: {
        invoiceId: inv.id,
        amountMinor,
        sourceRef: paymentSourceRef,
        expectedInvoiceVersion: inv.version,
      },
      idempotencyKey: `pay-${inv.id}-${inv.version}-${amountMinor}`,
    });
  }

  return (
    <section className="rounded-lg border border-border bg-surface p-5 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-4">
        <div>
          <p className="font-mono text-xs font-semibold uppercase tracking-wider text-brand-primary">
            Stage 8 — Vertical Slice 4: Finance, Billing, Payments &amp; Double-Entry Ledger
          </p>
          <p className="mt-0.5 text-xs text-ink-muted">
            Strict separation of Settlement &rarr; Invoice (SoD + FX) &rarr;
            Payment &rarr; Balanced General Ledger in integer minor units (ISO
            4217).
          </p>
        </div>
        <span
          data-testid="ledger-balance-badge"
          className={`rounded border px-2 py-0.5 font-mono text-xs font-semibold ${
            ledgerBalanced
              ? "border-semantic-ok/30 bg-emerald-50 text-semantic-ok"
              : "border-semantic-danger/30 bg-red-50 text-semantic-danger"
          }`}
        >
          Ledger {ledgerBalanced ? "BALANCED" : "UNBALANCED"} (DR{" "}
          {fmtMinor(totalLedgerDebit)} = CR {fmtMinor(totalLedgerCredit)})
        </span>
      </div>

      {/* FX Rates & Budgets */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
        <div className="rounded border border-border p-4 space-y-2">
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            Simulated FX Reference Rates (to USD)
          </h3>
          <div className="flex flex-wrap gap-2 font-mono">
            {props.fxRates.map((fx) => (
              <span
                key={fx.id}
                className="rounded border border-border bg-surface-muted px-2.5 py-1 text-ink-primary"
              >
                {fx.baseCurrency}/{fx.quoteCurrency}: {fx.rate}
              </span>
            ))}
          </div>
        </div>

        <div className="rounded border border-border p-4 space-y-2">
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            Cost Center Expense Budgets
          </h3>
          <div className="space-y-1.5 font-mono">
            {props.budgets.map((b) => (
              <div
                key={b.id}
                className="flex items-center justify-between gap-2 rounded bg-surface-muted/60 px-2.5 py-1"
              >
                <span>
                  {costCenterMap.get(b.costCenterId)?.code ?? b.costCenterId} (
                  {b.fiscalYear})
                </span>
                <span className="tabular-nums">
                  Actual {fmtMinor(b.actualMinor, b.currency)} /{" "}
                  {fmtMinor(b.allocatedMinor, b.currency)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Step 1 & Step 2 Forms: Settlement -> Invoice */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 text-xs">
        <form
          onSubmit={handleFinalizeSettlement}
          className="rounded-md border border-border bg-surface-muted/50 p-4 space-y-3"
        >
          <h3 className="font-semibold uppercase tracking-wide text-ink-primary">
            1. Finalize Settlement (from Delivered Schedule)
          </h3>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label
                htmlFor="settlement-schedule-select"
                className="block font-medium text-ink-secondary"
              >
                Delivered Schedule
              </label>
              <select
                id="settlement-schedule-select"
                data-testid="settlement-schedule-select"
                value={activeSchedule?.id ?? ""}
                onChange={(e) => setSelectedScheduleId(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2.5 py-1.5 font-mono text-ink-primary"
              >
                {settleableSchedules.length === 0 ? (
                  <option value="">No delivered schedules yet</option>
                ) : (
                  settleableSchedules.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.scheduleNumber} ({s.deliveredQuantity} {s.quantityUnit})
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label
                htmlFor="settlement-adj-input"
                className="block font-medium text-ink-secondary"
              >
                Adjustment (Minor Units)
              </label>
              <input
                id="settlement-adj-input"
                data-testid="settlement-adjustment-input"
                type="number"
                value={adjustmentMinorInput}
                onChange={(e) => setAdjustmentMinorInput(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2.5 py-1.5 font-mono tabular-nums text-ink-primary"
              />
            </div>
          </div>
          <button
            type="submit"
            data-testid="finalize-settlement-btn"
            disabled={props.busyAction !== null || !activeSchedule}
            className="rounded-md bg-brand-primary px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            Finalize Settlement
          </button>
        </form>

        <form
          onSubmit={handleCreateInvoice}
          className="rounded-md border border-border bg-surface-muted/50 p-4 space-y-3"
        >
          <h3 className="font-semibold uppercase tracking-wide text-ink-primary">
            2. Create Invoice Draft (from Settlement)
          </h3>
          <div className="grid grid-cols-3 gap-2">
            <div>
              <label
                htmlFor="inv-settlement-select"
                className="block font-medium text-ink-secondary"
              >
                Settlement
              </label>
              <select
                id="inv-settlement-select"
                value={activeSettlement?.id ?? ""}
                onChange={(e) => setSelectedSettlementId(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono text-ink-primary"
              >
                {finalizedSettlements.length === 0 ? (
                  <option value="">No finalized settlements</option>
                ) : (
                  finalizedSettlements.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.settlementNumber}
                    </option>
                  ))
                )}
              </select>
            </div>
            <div>
              <label
                htmlFor="inv-cc-select"
                className="block font-medium text-ink-secondary"
              >
                Cost Center
              </label>
              <select
                id="inv-cc-select"
                value={activeCostCenter?.id ?? ""}
                onChange={(e) => setSelectedCostCenterId(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono text-ink-primary"
              >
                {props.costCenters.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.code}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label
                htmlFor="inv-currency-select"
                className="block font-medium text-ink-secondary"
              >
                Original Currency
              </label>
              <select
                id="inv-currency-select"
                data-testid="invoice-currency-select"
                value={invoiceCurrency}
                onChange={(e) => setInvoiceCurrency(e.target.value)}
                className="mt-1 w-full rounded border border-border bg-surface px-2 py-1.5 font-mono text-ink-primary"
              >
                <option value="USD">USD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
                <option value="BRL">BRL</option>
                <option value="JPY">JPY</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            data-testid="create-invoice-btn"
            disabled={props.busyAction !== null || !activeSettlement}
            className="rounded-md bg-brand-primary px-3 py-1.5 font-medium text-white hover:bg-brand-hover disabled:opacity-50"
          >
            Create Invoice Draft
          </button>
        </form>
      </div>

      {/* Invoices & Payments */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <h3 className="font-semibold uppercase tracking-wide text-ink-secondary">
            3. Invoices (AR / AP) &amp; Payments
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor="payment-amt-input"
              className="font-medium text-ink-secondary"
            >
              Payment (Minor Units):
            </label>
            <input
              id="payment-amt-input"
              data-testid="payment-amount-minor-input"
              type="number"
              min={1}
              value={paymentAmountMinor}
              onChange={(e) => setPaymentAmountMinor(e.target.value)}
              className="w-28 rounded border border-border bg-surface px-2 py-1 font-mono tabular-nums text-ink-primary"
            />
            <label
              htmlFor="payment-src-input"
              className="font-medium text-ink-secondary"
            >
              Ref:
            </label>
            <input
              id="payment-src-input"
              type="text"
              value={paymentSourceRef}
              onChange={(e) => setPaymentSourceRef(e.target.value)}
              className="w-32 rounded border border-border bg-surface px-2 py-1 font-mono text-ink-primary"
            />
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-border">
          <table
            className="w-full text-left text-xs"
            data-testid="invoices-table"
          >
            <thead className="bg-surface-muted text-ink-secondary">
              <tr>
                <th className="px-3 py-2 font-medium">Invoice</th>
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Original</th>
                <th className="px-3 py-2 font-medium">Reporting (USD)</th>
                <th className="px-3 py-2 font-medium">Paid</th>
                <th className="px-3 py-2 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {props.invoices.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-3 py-3 text-center text-ink-muted">
                    No invoices created in this epoch yet.
                  </td>
                </tr>
              ) : (
                props.invoices.map((inv) => (
                  <tr key={inv.id}>
                    <td className="px-3 py-2 text-ink-primary">
                      {inv.invoiceNumber} (v{inv.version}) · {inv.direction}
                    </td>
                    <td className="px-3 py-2 font-semibold">{inv.status}</td>
                    <td className="px-3 py-2 tabular-nums">
                      {fmtMinor(inv.originalAmountMinor, inv.originalCurrency)}{" "}
                      (FX {inv.fxRateApplied})
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {fmtMinor(inv.reportingAmountMinor, inv.reportingCurrency)}
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {fmtMinor(inv.paidAmountMinor, inv.originalCurrency)}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap gap-1.5">
                        {inv.status === "DRAFT" ? (
                          <button
                            type="button"
                            data-testid="issue-invoice-btn"
                            onClick={() => handleIssueInvoice(inv)}
                            disabled={props.busyAction !== null}
                            className="rounded border border-semantic-ok/40 bg-emerald-50 px-2.5 py-0.5 text-semantic-ok hover:bg-emerald-100 disabled:opacity-50"
                          >
                            Issue (Admin)
                          </button>
                        ) : null}
                        {inv.status === "ISSUED" ||
                        inv.status === "PARTIALLY_PAID" ? (
                          <button
                            type="button"
                            data-testid="post-payment-btn"
                            onClick={() => handlePostPayment(inv)}
                            disabled={props.busyAction !== null}
                            className="rounded bg-brand-primary px-2.5 py-0.5 text-white hover:bg-brand-hover disabled:opacity-50"
                          >
                            Post Payment
                          </button>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* General Ledger Double-Entry Lines */}
      <div className="space-y-2">
        <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-secondary">
          4. General Ledger (Balanced Double-Entry Journal Lines)
        </h3>
        <div className="max-h-48 overflow-auto rounded border border-border">
          <table
            className="w-full text-left text-xs"
            data-testid="journal-lines-table"
          >
            <thead className="sticky top-0 bg-surface-muted text-ink-secondary">
              <tr>
                <th className="px-2.5 py-1.5 font-medium">Account</th>
                <th className="px-2.5 py-1.5 font-medium">Cost Center</th>
                <th className="px-2.5 py-1.5 font-medium">Debit (USD)</th>
                <th className="px-2.5 py-1.5 font-medium">Credit (USD)</th>
                <th className="px-2.5 py-1.5 font-medium">Original Ref</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border font-mono">
              {props.journalLines.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-3 py-3 text-center text-ink-muted">
                    No journal entries posted yet.
                  </td>
                </tr>
              ) : (
                props.journalLines.map((line) => {
                  const acc = accountMap.get(line.accountId);
                  const cc = costCenterMap.get(line.costCenterId);
                  return (
                    <tr key={line.id}>
                      <td className="px-2.5 py-1">
                        {acc ? `${acc.code} · ${acc.name}` : line.accountId}
                      </td>
                      <td className="px-2.5 py-1">
                        {cc ? cc.code : line.costCenterId}
                      </td>
                      <td className="px-2.5 py-1 tabular-nums">
                        {fmtMinor(line.debitMinor)}
                      </td>
                      <td className="px-2.5 py-1 tabular-nums">
                        {fmtMinor(line.creditMinor)}
                      </td>
                      <td className="px-2.5 py-1 text-ink-secondary">
                        {fmtMinor(
                          line.originalAmountMinor,
                          line.originalCurrency
                        )}{" "}
                        @{line.fxRateApplied}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
}